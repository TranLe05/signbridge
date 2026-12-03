from datetime import datetime, timezone
import secrets
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError, ConflictError, ErrorCode, NotFoundError
from app.core.security import now_utc
from app.models.organization import Organization, OrganizationMember, OrgSubscription
from app.services.entitlements import grant_window, pro_status


def entitlement_for(db: Session, user) -> dict:
    """Hàm dùng chung kiểm tra toàn bộ quyền lợi Pro của user (Paid, Reward, Organization)."""
    return pro_status(
        user.paid_pro_until,
        user.reward_pro_until,
        org_until=org_pro_until(db, user.id),
    )


def org_pro_until(db: Session, user_id):
    """Hạn Pro muộn nhất mà user được hưởng nhờ tổ chức (chỉ tính thành viên đang active)."""
    now = now_utc()
    return db.scalar(
        select(func.max(OrgSubscription.ends_at))
        .join(OrganizationMember, OrganizationMember.organization_id == OrgSubscription.organization_id)
        .where(
            OrganizationMember.user_id == user_id,
            OrganizationMember.status == "active",
            OrgSubscription.status == "active",
            OrgSubscription.starts_at <= now,
            OrgSubscription.ends_at > now,
        )
    )


def active_subscription(db: Session, org_id) -> OrgSubscription | None:
    now = now_utc()
    return db.scalar(
        select(OrgSubscription)
        .where(
            OrgSubscription.organization_id == org_id,
            OrgSubscription.status == "active",
            OrgSubscription.starts_at <= now,
            OrgSubscription.ends_at > now,
        )
        .order_by(OrgSubscription.seat_limit.desc())
        .limit(1)
    )


def activate_subscription(
    db: Session,
    org_id,
    *,
    plan_id: str,
    days: int,
    seat_limit: int,
    amount: int,
    order_id: str | None = None,
    proposal_ref: str | None = None,
    scope_notes: str | None = None,
):
    """Cộng dồn nếu tổ chức còn hạn. Người gọi tự commit."""
    last_end = db.scalar(
        select(func.max(OrgSubscription.ends_at)).where(
            OrgSubscription.organization_id == org_id,
            OrgSubscription.status == "active",
        )
    )
    starts, ends = grant_window(last_end, days)
    sub = OrgSubscription(
        organization_id=org_id,
        plan_id=plan_id,
        seat_limit=seat_limit,
        starts_at=starts,
        ends_at=ends,
        amount=amount,
        payment_order_id=order_id,
        proposal_ref=proposal_ref,
        scope_notes=scope_notes,
    )
    db.add(sub)
    return sub


def seats_used(db: Session, org_id) -> int:
    """Chỉ đếm học viên (learner) đang active trong công ty."""
    return (
        db.scalar(
            select(func.count(OrganizationMember.id)).where(
                OrganizationMember.organization_id == org_id,
                OrganizationMember.role == "learner",
                OrganizationMember.status == "active",
            )
        )
        or 0
    )


def get_active_membership(db: Session, org_id, user_id) -> OrganizationMember | None:
    return db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == org_id,
            OrganizationMember.user_id == user_id,
            OrganizationMember.status == "active",
        )
    )


def require_org_role(db: Session, org_id, user, allowed_roles: tuple[str, ...]) -> OrganizationMember:
    """Kiểm tra quyền trong công ty (không dùng quyền admin hệ thống của User.role)."""
    org = db.scalar(select(Organization).where(Organization.id == org_id))
    if org is None:
        raise NotFoundError("Organization not found")

    member = get_active_membership(db, org_id, user.id)
    if member is None or member.role not in allowed_roles:
        raise AppError(403, ErrorCode.FORBIDDEN, "Insufficient permissions in this organization")
    return member


def get_my_organization(db: Session, user) -> Organization | None:
    """Lấy tổ chức mà user đang có membership active."""
    return db.scalar(
        select(Organization)
        .join(OrganizationMember, OrganizationMember.organization_id == Organization.id)
        .where(
            OrganizationMember.user_id == user.id,
            OrganizationMember.status == "active",
        )
    )


def create_organization(
    db: Session,
    user,
    *,
    name: str,
    contact_email: str | None = None,
) -> Organization:
    """Tạo tổ chức mới và gán người tạo làm owner (Admin công ty) đang active."""
    existing_active = db.scalar(
        select(OrganizationMember.id).where(
            OrganizationMember.user_id == user.id,
            OrganizationMember.status == "active",
        )
    )
    if existing_active is not None:
        raise ConflictError("You already belong to an active organization")

    org = Organization(
        name=name.strip(),
        contact_email=contact_email.strip().lower() if contact_email else None,
        owner_user_id=user.id,
    )
    db.add(org)
    db.flush()

    owner_member = OrganizationMember(
        organization_id=org.id,
        user_id=user.id,
        email=getattr(user, "email", None),
        role="owner",
        status="active",
    )
    db.add(owner_member)
    db.commit()
    db.refresh(org)
    return org


def list_members(
    db: Session,
    org_id,
    user,
    *,
    status: str | None = "active",
) -> list[OrganizationMember]:
    """Liệt kê thành viên của công ty; mặc định chỉ lấy status='active'."""
    require_org_role(db, org_id, user, ("owner", "teacher"))
    stmt = select(OrganizationMember).where(OrganizationMember.organization_id == org_id)
    if status is not None:
        stmt = stmt.where(OrganizationMember.status == status)
    return list(db.scalars(stmt.order_by(OrganizationMember.created_at.asc())).all())


def add_learner(
    db: Session,
    org_id,
    actor_user,
    *,
    email: str,
    target_user_id=None,
) -> OrganizationMember:
    """Admin công ty thêm học viên vào danh sách và chiếm 1 suất nếu đang active."""
    require_org_role(db, org_id, actor_user, ("owner",))
    normalized_email = email.strip().lower()

    org = db.scalar(select(Organization).where(Organization.id == org_id).with_for_update())
    if org is None:
        raise NotFoundError("Organization not found")

    sub = active_subscription(db, org_id)
    if sub is None:
        raise AppError(403, ErrorCode.FORBIDDEN, "This organization has no active plan")

    used = seats_used(db, org_id)
    if used >= sub.seat_limit:
        raise AppError(
            409,
            ErrorCode.CONFLICT,
            "No seats left",
            {"seatLimit": sub.seat_limit, "used": used},
        )

    existing_active_email = db.scalar(
        select(OrganizationMember.id).where(
            OrganizationMember.organization_id == org_id,
            OrganizationMember.email == normalized_email,
            OrganizationMember.status == "active",
        )
    )
    if existing_active_email is not None:
        raise ConflictError("Learner is already active in this organization")

    if target_user_id is not None:
        other_active_org = db.scalar(
            select(OrganizationMember.id).where(
                OrganizationMember.user_id == target_user_id,
                OrganizationMember.status == "active",
            )
        )
        if other_active_org is not None:
            raise ConflictError("User already belongs to an active organization")

    member = OrganizationMember(
        organization_id=org_id,
        user_id=target_user_id,
        email=normalized_email,
        role="learner",
        status="active",
    )
    db.add(member)
    db.commit()
    db.refresh(member)
    return member


def invite_teacher(
    db: Session,
    org_id,
    actor_user,
    *,
    email: str,
    invited_user_id=None,
) -> OrganizationMember:
    """Admin công ty mời giáo viên qua email."""
    require_org_role(db, org_id, actor_user, ("owner",))
    normalized_email = email.strip().lower()

    # Kiểm tra nếu email/user đã là giáo viên active ở bất kỳ công ty nào khác
    conflict_stmt = select(OrganizationMember).where(
        OrganizationMember.role == "teacher",
        OrganizationMember.status == "active",
        OrganizationMember.organization_id != org_id,
    )
    if invited_user_id is not None:
        conflict_stmt = conflict_stmt.where(
            (OrganizationMember.email == normalized_email)
            | (OrganizationMember.user_id == invited_user_id)
        )
    else:
        conflict_stmt = conflict_stmt.where(OrganizationMember.email == normalized_email)

    if db.scalar(conflict_stmt) is not None:
        raise ConflictError("Teacher already belongs to another organization")

    existing_in_org = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == org_id,
            OrganizationMember.email == normalized_email,
            OrganizationMember.status == "active",
        )
    )
    if existing_in_org is not None:
        raise ConflictError("This email is already active in this organization")

    member = OrganizationMember(
        organization_id=org_id,
        user_id=invited_user_id,
        email=normalized_email,
        role="teacher",
        status="active",
    )
    db.add(member)
    db.commit()
    db.refresh(member)
    return member


def accept_teacher_invitation(db: Session, user, *, email: str | None = None) -> OrganizationMember:
    """Giáo viên đăng nhập/đăng ký bằng đúng email được mời để gắn user_id và nhận quyền."""
    target_email = (email or getattr(user, "email", "") or "").strip().lower()
    if not target_email:
        raise AppError(400, ErrorCode.BAD_REQUEST, "Email is required")

    other_teacher = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.role == "teacher",
            OrganizationMember.status == "active",
            OrganizationMember.user_id == user.id,
        )
    )
    if other_teacher is not None:
        # Nếu đã gắn với chính lời mời này thì trả về luôn
        if (other_teacher.email or "").lower() == target_email:
            return other_teacher
        raise ConflictError("Teacher already belongs to another organization")

    invitation = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.role == "teacher",
            OrganizationMember.status == "active",
            OrganizationMember.email == target_email,
        )
    )
    if invitation is None:
        raise NotFoundError("No active teacher invitation found for this email")

    if invitation.user_id is not None and invitation.user_id != user.id:
        raise ConflictError("This invitation is already claimed by another account")

    invitation.user_id = user.id
    db.commit()
    db.refresh(invitation)
    return invitation


def remove_member(db: Session, org_id, actor_user, member_id) -> OrganizationMember:
    """Chuyển thành viên sang inactive thay vì xóa dòng khỏi DB."""
    require_org_role(db, org_id, actor_user, ("owner",))

    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.id == member_id,
            OrganizationMember.organization_id == org_id,
        )
    )
    if member is None:
        raise NotFoundError("Organization member not found")

    if member.role == "owner":
        raise AppError(400, ErrorCode.BAD_REQUEST, "Cannot deactivate organization owner")

    member.status = "inactive"
    db.commit()
    db.refresh(member)
    return member

import uuid
from datetime import timedelta

from sqlalchemy import or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError, ConflictError, ErrorCode, NotFoundError
from app.core.security import as_utc, generate_opaque_token, hash_token, now_utc
from app.models.classroom import ClassEnrollment, Classroom, OrganizationInvitation
from app.models.organization import Organization, OrganizationMember
from app.models.user import User
from app.services.organizations import active_subscription, seats_used

INVITE_TTL = timedelta(days=7)


def normalize_email(email: str) -> str:
    return email.strip().lower()


# ---------- helpers ----------
def _lock_org(db: Session, org_id) -> Organization:
    """Khóa dòng công ty: hai request cùng tranh suất cuối sẽ xếp hàng (chỉ có tác dụng trên PostgreSQL)."""
    org = db.scalar(select(Organization).where(Organization.id == org_id).with_for_update())
    if org is None:
        raise NotFoundError("Organization not found")
    return org


def _require_plan(db: Session, org_id):
    sub = active_subscription(db, org_id)
    if sub is None:
        raise AppError(403, ErrorCode.SUBSCRIPTION_INACTIVE, "This organization has no active plan")
    return sub


def _get_member(db: Session, org_id, member_id) -> OrganizationMember:
    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.id == member_id, OrganizationMember.organization_id == org_id
        )
    )
    if member is None:
        raise NotFoundError("Member not found")
    return member


def _belongs_elsewhere(db: Session, org_id, email: str) -> bool:
    """Email (hoặc tài khoản mang email đó) đang active/invited ở công ty khác."""
    user_id = db.scalar(select(User.id).where(User.email == email))
    cond = OrganizationMember.email == email
    if user_id is not None:
        cond = or_(cond, OrganizationMember.user_id == user_id)
    return (
        db.scalar(
            select(OrganizationMember.id).where(
                OrganizationMember.organization_id != org_id,
                OrganizationMember.status.in_(("active", "invited")),
                cond,
            ).limit(1)
        )
        is not None
    )


def _issue_invitation(db: Session, member: OrganizationMember) -> str:
    """Hủy lời mời cũ chưa dùng, tạo lời mời mới. Chỉ lưu hash; token thô chỉ gửi qua email."""
    now = now_utc()
    db.execute(
        update(OrganizationInvitation)
        .where(OrganizationInvitation.member_id == member.id, OrganizationInvitation.accepted_at.is_(None))
        .values(expires_at=now)
    )
    token = generate_opaque_token()
    db.add(
        OrganizationInvitation(
            organization_id=member.organization_id,
            member_id=member.id,
            token_hash=hash_token(token),
            expires_at=now + INVITE_TTL,
        )
    )
    return token


def seat_summary(db: Session, org_id) -> dict:
    sub = active_subscription(db, org_id)
    used = seats_used(db, org_id)
    limit = sub.seat_limit if sub else None
    return {"seatLimit": limit, "seatsUsed": used, "seatsAvailable": None if limit is None else max(limit - used, 0)}


# ---------- thêm / mời ----------
def add_learner(db: Session, org_id, email: str) -> tuple[OrganizationMember, str]:
    """Thêm học viên bằng email (chưa cần tài khoản). Active và chiếm suất ngay. Trả (member, token_mời)."""
    email = normalize_email(email)
    _lock_org(db, org_id)
    sub = _require_plan(db, org_id)

    existing = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == org_id, OrganizationMember.email == email
        )
    )
    if existing is not None:
        if existing.status == "inactive":
            raise AppError(409, ErrorCode.MEMBER_INACTIVE, "Member is inactive; reactivate instead")
        raise AppError(409, ErrorCode.ALREADY_MEMBER, "Email is already a member of this organization")
    if _belongs_elsewhere(db, org_id, email):
        raise AppError(409, ErrorCode.BELONGS_TO_OTHER_ORG, "Email is active in another organization")

    used = seats_used(db, org_id)
    if used >= sub.seat_limit:
        raise AppError(409, ErrorCode.SEAT_LIMIT_REACHED, "No seats left", {"seatLimit": sub.seat_limit, "used": used})

    member = OrganizationMember(organization_id=org_id, user_id=None, email=email, role="learner", status="active")
    db.add(member)
    db.flush()
    token = _issue_invitation(db, member)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, ErrorCode.BELONGS_TO_OTHER_ORG, "Email is active in another organization")
    db.refresh(member)
    return member, token


def invite_teacher(db: Session, org_id, email: str) -> tuple[OrganizationMember, str]:
    """Mời giáo viên (status=invited cho đến khi nhận lời mời). Mời lại cùng email thì cấp token mới, không tạo dòng trùng."""
    email = normalize_email(email)
    _lock_org(db, org_id)

    existing = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == org_id, OrganizationMember.email == email
        )
    )
    if existing is not None:
        if existing.status == "inactive":
            raise AppError(409, ErrorCode.MEMBER_INACTIVE, "Member is inactive; reactivate instead")
        if existing.status == "active" or existing.role != "teacher":
            raise AppError(409, ErrorCode.ALREADY_MEMBER, "Email is already a member of this organization")
        member = existing  # đang invited: gửi lại
    else:
        if _belongs_elsewhere(db, org_id, email):
            raise AppError(409, ErrorCode.BELONGS_TO_OTHER_ORG, "Email belongs to another organization")
        member = OrganizationMember(organization_id=org_id, user_id=None, email=email, role="teacher", status="invited")
        db.add(member)
        db.flush()
    token = _issue_invitation(db, member)
    db.commit()
    db.refresh(member)
    return member, token


def resend_invitation(db: Session, org_id, member_id) -> tuple[OrganizationMember, str]:
    member = _get_member(db, org_id, member_id)
    if member.status == "inactive":
        raise AppError(409, ErrorCode.MEMBER_INACTIVE, "Member is inactive")
    if member.user_id is not None or member.role == "owner":
        raise ConflictError("Member has already accepted the invitation")
    token = _issue_invitation(db, member)
    db.commit()
    return member, token


def accept_invitation(db: Session, user: User, token: str) -> OrganizationMember:
    """Người dùng đã đăng nhập gửi token. Cần: token hợp lệ VÀ email tài khoản trùng email được mời."""
    now = now_utc()
    inv = db.scalar(
        select(OrganizationInvitation).where(OrganizationInvitation.token_hash == hash_token(token)).with_for_update()
    )
    if inv is None or inv.accepted_at is not None or as_utc(inv.expires_at) <= now:
        raise AppError(400, ErrorCode.INVALID_TOKEN, "Invitation is invalid, expired or already used")

    member = db.scalar(select(OrganizationMember).where(OrganizationMember.id == inv.member_id).with_for_update())
    if member is None:
        raise AppError(400, ErrorCode.INVALID_TOKEN, "Invitation is invalid, expired or already used")
    if member.status == "inactive":
        raise AppError(409, ErrorCode.MEMBER_INACTIVE, "Member is inactive")
    if normalize_email(user.email) != member.email:
        raise AppError(403, ErrorCode.INVITE_EMAIL_MISMATCH, "Signed-in email does not match the invited email")
    if member.user_id not in (None, user.id):
        raise AppError(400, ErrorCode.INVALID_TOKEN, "Invitation is invalid, expired or already used")

    other = db.scalar(
        select(OrganizationMember.id).where(
            OrganizationMember.user_id == user.id,
            OrganizationMember.status == "active",
            OrganizationMember.id != member.id,
        )
    )
    if other is not None:
        raise AppError(409, ErrorCode.BELONGS_TO_OTHER_ORG, "Account is active in another organization")

    member.user_id = user.id
    if member.status == "invited":
        member.status = "active"
    inv.accepted_at = now
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, ErrorCode.BELONGS_TO_OTHER_ORG, "Account is active in another organization")
    db.refresh(member)
    return member


# ---------- danh sách / ngừng / kích hoạt lại ----------
def list_members(db: Session, actor: OrganizationMember, role: str | None, status: str | None) -> list[dict]:
    if actor.role == "teacher":
        role = "learner"  # giáo viên chỉ thấy học viên
    stmt = (
        select(OrganizationMember, User.display_name)
        .outerjoin(User, User.id == OrganizationMember.user_id)
        .where(OrganizationMember.organization_id == actor.organization_id)
        .order_by(OrganizationMember.created_at.asc(), OrganizationMember.email.asc())
    )
    if role:
        stmt = stmt.where(OrganizationMember.role == role)
    if status:
        stmt = stmt.where(OrganizationMember.status == status)
    return [
        {
            "memberId": str(m.id),
            "userId": str(m.user_id) if m.user_id else None,
            "email": m.email,
            "displayName": name,
            "role": m.role,
            "status": m.status,
        }
        for m, name in db.execute(stmt).all()
    ]


def deactivate_member(db: Session, actor: OrganizationMember, member_id) -> OrganizationMember:
    member = _get_member(db, actor.organization_id, member_id)
    if member.id == actor.id:
        raise ConflictError("You cannot deactivate yourself")
    if member.role == "owner":
        raise ConflictError("The organization admin cannot be deactivated")
    if member.status == "inactive":
        return member

    if member.role == "teacher":
        class_ids = [
            str(c) for c in db.scalars(select(Classroom.id).where(Classroom.teacher_member_id == member.id))
        ]
        if class_ids:
            raise AppError(409, ErrorCode.TEACHER_HAS_CLASSES, "Reassign the teacher's classes first", {"classIds": class_ids})

    now = now_utc()
    member.status = "inactive"
    db.execute(
        update(ClassEnrollment)
        .where(ClassEnrollment.member_id == member.id, ClassEnrollment.removed_at.is_(None))
        .values(removed_at=now)
    )
    db.execute(
        update(OrganizationInvitation)
        .where(OrganizationInvitation.member_id == member.id, OrganizationInvitation.accepted_at.is_(None))
        .values(expires_at=now)
    )
    db.commit()
    db.refresh(member)
    return member


def reactivate_member(db: Session, actor: OrganizationMember, member_id) -> tuple[OrganizationMember, str | None]:
    """Kích hoạt lại. Không tự xếp lại lớp. Trả (member, token_mới_nếu_chưa_có_tài_khoản)."""
    org_id = actor.organization_id
    _lock_org(db, org_id)
    member = _get_member(db, org_id, member_id)
    if member.status != "inactive":
        return member, None

    if member.role == "learner":
        sub = _require_plan(db, org_id)
        used = seats_used(db, org_id)
        if used >= sub.seat_limit:
            raise AppError(409, ErrorCode.SEAT_LIMIT_REACHED, "No seats left", {"seatLimit": sub.seat_limit, "used": used})
    if _belongs_elsewhere(db, org_id, member.email):
        raise AppError(409, ErrorCode.BELONGS_TO_OTHER_ORG, "Member is active in another organization")

    token = None
    if member.role == "learner" or member.user_id is not None:
        member.status = "active"
    else:
        member.status = "invited"
    if member.user_id is None:
        token = _issue_invitation(db, member)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, ErrorCode.BELONGS_TO_OTHER_ORG, "Member is active in another organization")
    db.refresh(member)
    return member, token

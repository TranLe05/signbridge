import secrets

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError, ConflictError, ErrorCode, NotFoundError
from app.core.security import now_utc
from app.models.organization import Organization, OrganizationMember, OrgSubscription
from app.services.entitlements import grant_window

from sqlalchemy.orm import Session
from app.services.entitlements import pro_status




def entitlement_for(db: Session, user) -> dict:
    """Hàm dùng chung kiểm tra toàn bộ quyền lợi Pro của user (Paid, Reward, Organization)."""
    return pro_status(
        user.paid_pro_until, 
        user.reward_pro_until, 
        org_until=org_pro_until(db, user.id)
    )


def org_pro_until(db: Session, user_id):
    """Hạn Pro muộn nhất mà user được hưởng nhờ tổ chức (None nếu không có)."""
    now = now_utc()
    return db.scalar(
        select(func.max(OrgSubscription.ends_at))
        .join(OrganizationMember, OrganizationMember.organization_id == OrgSubscription.organization_id)
        .where(OrganizationMember.user_id == user_id,
               OrgSubscription.status == "active",
               OrgSubscription.starts_at <= now,
               OrgSubscription.ends_at > now)
    )


def active_subscription(db: Session, org_id) -> OrgSubscription | None:
    now = now_utc()
    return db.scalar(
        select(OrgSubscription)
        .where(OrgSubscription.organization_id == org_id, OrgSubscription.status == "active",
               OrgSubscription.starts_at <= now, OrgSubscription.ends_at > now)
        .order_by(OrgSubscription.seat_limit.desc())
        .limit(1)
    )


def new_join_code() -> str:
    return secrets.token_hex(4).upper()          # 8 ký tự


def activate_subscription(db: Session, org_id, *, plan_id: str, days: int, seat_limit: int,
                          amount: int, order_id: str | None = None,
                          proposal_ref: str | None = None, scope_notes: str | None = None):
    """Cộng dồn nếu tổ chức còn hạn. Người gọi tự commit."""
    last_end = db.scalar(select(func.max(OrgSubscription.ends_at)).where(
        OrgSubscription.organization_id == org_id, OrgSubscription.status == "active"))
    starts, ends = grant_window(last_end, days)
    sub = OrgSubscription(organization_id=org_id, plan_id=plan_id, seat_limit=seat_limit,
                          starts_at=starts, ends_at=ends, amount=amount, payment_order_id=order_id,
                          proposal_ref=proposal_ref, scope_notes=scope_notes)
    db.add(sub)
    return sub


def seats_used(db: Session, org_id) -> int:
    return db.scalar(select(func.count(OrganizationMember.id)).where(
        OrganizationMember.organization_id == org_id, OrganizationMember.role == "learner")) or 0


def join_organization(db: Session, user, code: str) -> OrganizationMember:
    # Khóa dòng tổ chức: 2 người cùng vào suất cuối thì người sau thấy đã hết chỗ.
    org = db.scalar(select(Organization).where(Organization.join_code == code.strip().upper())
                    .with_for_update())
    if org is None:
        raise NotFoundError("Invalid join code")
    if db.scalar(select(OrganizationMember.id).where(OrganizationMember.user_id == user.id)):
        raise ConflictError("You already belong to an organization")
    sub = active_subscription(db, org.id)
    if sub is None:
        raise AppError(403, ErrorCode.FORBIDDEN, "This organization has no active plan")
    used = seats_used(db, org.id)
    if used >= sub.seat_limit:
        raise AppError(409, ErrorCode.CONFLICT, "No seats left",
                       {"seatLimit": sub.seat_limit, "used": used})
    member = OrganizationMember(organization_id=org.id, user_id=user.id, role="learner")
    db.add(member)
    db.commit()
    return member
import uuid
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_current_admin
from app.core.envelope import success
from app.core.errors import AppError, ErrorCode, NotFoundError, ConflictError
from app.core.rate_limit import RateLimiter
from app.db.database import get_db
from app.models.organization import Organization, OrganizationMember
from app.models.user import User
from app.schemas.organization import (
    AdminSubscriptionReq, CreateOrgReq, JoinOrgReq, MemberOut, OrgMeOut
)
from app.services import organizations

router = APIRouter(tags=["organizations"])

@router.post("/organizations")
def create_organization(
    body: CreateOrgReq, 
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    # Kiểm tra xem user đã thuộc tổ chức nào chưa
    if db.scalar(select(OrganizationMember.id).where(OrganizationMember.user_id == current_user.id)):
        raise ConflictError("You already belong to an organization")

    org = Organization(
        name=body.name,
        contact_email=body.contact_email,
        join_code=organizations.new_join_code(),
        owner_user_id=current_user.id
    )
    db.add(org)
    db.flush() # Lấy org.id

    member = OrganizationMember(
        organization_id=org.id,
        user_id=current_user.id,
        role="owner"
    )
    db.add(member)
    db.commit()
    
    return success({"message": "Organization created successfully", "id": str(org.id)})


@router.get("/organizations/me")
def get_my_organization(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    member = db.scalar(select(OrganizationMember).where(OrganizationMember.user_id == current_user.id))
    if not member:
        raise NotFoundError("You do not belong to any organization")

    org = db.get(Organization, member.organization_id)
    sub = organizations.active_subscription(db, org.id)
    used = organizations.seats_used(db, org.id)

    return success(OrgMeOut(
        id=str(org.id),
        name=org.name,
        role=member.role,
        # Chỉ trả join_code nếu là owner
        join_code=org.join_code if member.role == "owner" else None,
        plan_id=sub.plan_id if sub else None,
        seat_limit=sub.seat_limit if sub else None,
        seats_used=used
    ))


@router.post("/organizations/join", dependencies=[Depends(RateLimiter("org:join", 10, 60))])
def join_organization(
    body: JoinOrgReq, 
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    member = organizations.join_organization(db, current_user, body.join_code)
    return success({"message": "Joined successfully", "organizationId": str(member.organization_id)})


@router.get("/organizations/{org_id}/members")
def list_members(org_id: uuid.UUID, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    org = db.get(Organization, org_id)
    if not org or org.owner_user_id != current_user.id:
        raise AppError(403, ErrorCode.FORBIDDEN, "Only the owner can view members")

    members = db.execute(
        select(OrganizationMember, User)
        .join(User, User.id == OrganizationMember.user_id)
        .where(OrganizationMember.organization_id == org_id)
        .order_by(OrganizationMember.created_at)
    ).all()

    return success([
        MemberOut(
            user_id=str(u.id),
            display_name=u.display_name,
            email=u.email,
            role=m.role,
            joined_at=m.created_at
        ) for m, u in members
    ])


@router.delete("/organizations/{org_id}/members/{user_id}")
def remove_member(
    org_id: uuid.UUID, 
    user_id: uuid.UUID, 
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    org = db.get(Organization, org_id)
    if not org or org.owner_user_id != current_user.id:
        raise AppError(403, ErrorCode.FORBIDDEN, "Only the owner can remove members")
    
    if user_id == current_user.id:
        raise ConflictError("You cannot remove yourself")

    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == org_id,
            OrganizationMember.user_id == user_id
        )
    )
    if not member:
        raise NotFoundError("Member not found in this organization")

    db.delete(member)
    db.commit() # Khi gỡ ra, ghế (seat) tự động trống do logic đếm COUNT() lúc join.
    return success({"message": "Member removed successfully"})


# --- ADMIN ENDPOINT ---
@router.post("/admin/organizations/{org_id}/subscriptions")
def admin_create_subscription(
    org_id: uuid.UUID, 
    body: AdminSubscriptionReq, 
    db: Session = Depends(get_db), 
    admin: User = Depends(get_current_admin)
):
    org = db.get(Organization, org_id)
    if not org:
        raise NotFoundError("Organization not found")

    sub = organizations.activate_subscription(
        db=db,
        org_id=org_id,
        plan_id=body.plan_id,
        days=body.days,
        seat_limit=body.seat_limit,
        amount=body.amount,
        proposal_ref=body.proposal_ref,
        scope_notes=body.scope_notes
    )
    db.commit()
    
    return success({
        "message": "Subscription activated successfully",
        "subscriptionId": str(sub.id)
    })
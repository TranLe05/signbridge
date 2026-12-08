import uuid
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_current_user, require_org_owner
from app.core.envelope import success
from app.core.errors import AppError, ConflictError, ErrorCode, NotFoundError
from app.db.database import get_db
from app.models.organization import Organization, OrganizationMember
from app.models.user import User
from app.schemas.organization import AdminSubscriptionReq, CreateOrgReq, MemberOut, OrgMeOut
from app.services import organizations

router = APIRouter(tags=["organizations"])


@router.post("/organizations")
def create_organization(
    body: CreateOrgReq,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    existing_active = db.scalar(
        select(OrganizationMember.id).where(
            OrganizationMember.user_id == current_user.id,
            OrganizationMember.status == "active",
        )
    )
    if existing_active is not None:
        raise ConflictError("You already belong to an active organization")

    org = Organization(
        name=body.name.strip(),
        contact_email=body.contact_email.strip().lower() if body.contact_email else None,
        owner_user_id=current_user.id,
    )
    db.add(org)
    db.flush()

    member = OrganizationMember(
        organization_id=org.id,
        user_id=current_user.id,
        email=current_user.email.lower() if current_user.email else None,
        role="owner",
        status="active",
    )
    db.add(member)
    db.commit()
    db.refresh(org)

    return success({"message": "Organization created successfully", "id": str(org.id)})


@router.get("/organizations/me")
def get_my_organization(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.user_id == current_user.id,
            OrganizationMember.status == "active",
        )
    )
    if member is None:
        raise NotFoundError("You do not belong to any active organization")

    org = db.get(Organization, member.organization_id)
    if org is None:
        raise NotFoundError("Organization not found")

    sub = organizations.active_subscription(db, org.id)
    used = organizations.seats_used(db, org.id)

    return success(
        OrgMeOut(
            id=str(org.id),
            name=org.name,
            role=member.role,
            plan_id=sub.plan_id if sub else None,
            seat_limit=sub.seat_limit if sub else None,
            seats_used=used,
        )
    )


@router.get("/organizations/{org_id}/members")
def list_members(
    org_id: uuid.UUID,
    member_status: str = Query(default="active", alias="status", pattern="^(active|inactive)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    actor_member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == org_id,
            OrganizationMember.user_id == current_user.id,
            OrganizationMember.status == "active",
        )
    )
    if actor_member is None or actor_member.role not in ("owner", "teacher"):
        raise AppError(403, ErrorCode.FORBIDDEN, "Only organization owner or teacher can view members")

    rows = db.execute(
        select(OrganizationMember, User)
        .outerjoin(User, User.id == OrganizationMember.user_id)
        .where(
            OrganizationMember.organization_id == org_id,
            OrganizationMember.status == member_status,
        )
        .order_by(OrganizationMember.created_at.asc())
    ).all()

    return success(
        [
            MemberOut(
                user_id=str(u.id) if u else None,
                display_name=u.display_name if u else None,
                email=m.email or (u.email if u else None),
                role=m.role,
                status=m.status,
                joined_at=m.created_at,
            )
            for m, u in rows
        ]
    )


@router.delete("/organizations/{org_id}/members/{user_id}")
def remove_member(
    org_id: uuid.UUID,
    user_id: uuid.UUID,
    db: Session = Depends(get_db),
    owner_member: OrganizationMember = Depends(require_org_owner),
):
    if user_id == owner_member.user_id:
        raise ConflictError("You cannot deactivate yourself")

    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == org_id,
            OrganizationMember.user_id == user_id,
            OrganizationMember.status == "active",
        )
    )
    if member is None:
        raise NotFoundError("Active member not found in this organization")

    member.status = "inactive"
    db.commit()
    return success({"message": "Member deactivated successfully"})


# --- ADMIN ENDPOINT ---
@router.post("/admin/organizations/{org_id}/subscriptions")
def admin_create_subscription(
    org_id: uuid.UUID,
    body: AdminSubscriptionReq,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    org = db.get(Organization, org_id)
    if org is None:
        raise NotFoundError("Organization not found")

    sub = organizations.activate_subscription(
        db=db,
        org_id=org_id,
        plan_id=body.plan_id,
        days=body.days,
        seat_limit=body.seat_limit,
        amount=body.amount,
        proposal_ref=body.proposal_ref,
        scope_notes=body.scope_notes,
    )
    db.commit()

    return success(
        {
            "message": "Subscription activated successfully",
            "subscriptionId": str(sub.id),
        }
    )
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
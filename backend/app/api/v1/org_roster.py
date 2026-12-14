import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.envelope import success
from app.db.database import get_db
from app.models.organization import Organization, OrganizationMember
from app.models.user import User
from app.schemas.classroom import AcceptInvitationReq, EmailReq
from app.services import email_service, roster
from app.services.org_access import require_roles

router = APIRouter(tags=["org-roster"])
owner_only = require_roles("owner")
owner_or_teacher = require_roles("owner", "teacher")


def _send_invite(db: Session, member: OrganizationMember, token: str, tasks: BackgroundTasks) -> None:
    org = db.get(Organization, member.organization_id)
    tasks.add_task(email_service.send_org_invitation_email, member.email, org.name if org else "", member.role, token)


@router.post("/organizations/invitations/accept")
def accept_invitation(body: AcceptInvitationReq, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    m = roster.accept_invitation(db, user, body.token)
    return success({"organizationId": str(m.organization_id), "memberId": str(m.id), "role": m.role})


@router.get("/organizations/{org_id}/seats")
def get_seats(org_id: uuid.UUID, actor: OrganizationMember = Depends(owner_only), db: Session = Depends(get_db)):
    return success(roster.seat_summary(db, actor.organization_id))


@router.post("/organizations/{org_id}/teachers/invitations")
def invite_teacher(
    org_id: uuid.UUID, body: EmailReq, tasks: BackgroundTasks,
    actor: OrganizationMember = Depends(owner_only), db: Session = Depends(get_db),
):
    member, token = roster.invite_teacher(db, actor.organization_id, body.email)
    _send_invite(db, member, token, tasks)
    return success({"memberId": str(member.id), "status": member.status}, 201)


@router.post("/organizations/{org_id}/learners")
def add_learner(
    org_id: uuid.UUID, body: EmailReq, tasks: BackgroundTasks,
    actor: OrganizationMember = Depends(owner_only), db: Session = Depends(get_db),
):
    member, token = roster.add_learner(db, actor.organization_id, body.email)
    _send_invite(db, member, token, tasks)
    return success({"memberId": str(member.id), "status": member.status, **roster.seat_summary(db, actor.organization_id)}, 201)


@router.post("/organizations/{org_id}/members/{member_id}/invitation")
def resend_invitation(
    org_id: uuid.UUID, member_id: uuid.UUID, tasks: BackgroundTasks,
    actor: OrganizationMember = Depends(owner_only), db: Session = Depends(get_db),
):
    member, token = roster.resend_invitation(db, actor.organization_id, member_id)
    _send_invite(db, member, token, tasks)
    return success({"memberId": str(member.id)})


@router.get("/organizations/{org_id}/members")
def list_members(
    org_id: uuid.UUID,
    role: str | None = Query(default=None, pattern="^(owner|teacher|learner)$"),
    status: str | None = Query(default=None, pattern="^(active|invited|inactive)$"),
    actor: OrganizationMember = Depends(owner_or_teacher), db: Session = Depends(get_db),
):
    return success(roster.list_members(db, actor, role, status))


@router.delete("/organizations/{org_id}/members/{member_id}")
def deactivate_member(
    org_id: uuid.UUID, member_id: uuid.UUID,
    actor: OrganizationMember = Depends(owner_only), db: Session = Depends(get_db),
):
    member = roster.deactivate_member(db, actor, member_id)
    return success({"memberId": str(member.id), "status": member.status, **roster.seat_summary(db, actor.organization_id)})


@router.post("/organizations/{org_id}/members/{member_id}/reactivate")
def reactivate_member(
    org_id: uuid.UUID, member_id: uuid.UUID, tasks: BackgroundTasks,
    actor: OrganizationMember = Depends(owner_only), db: Session = Depends(get_db),
):
    member, token = roster.reactivate_member(db, actor, member_id)
    if token:
        _send_invite(db, member, token, tasks)
    return success({"memberId": str(member.id), "status": member.status, **roster.seat_summary(db, actor.organization_id)})

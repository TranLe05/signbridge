import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.envelope import success
from app.db.database import get_db
from app.models.organization import OrganizationMember
from app.schemas.classroom import SubmitReq
from app.services import assignments
from app.services.org_access import current_learner

router = APIRouter(prefix="/me", tags=["me-classroom"])


@router.get("/classes")
def my_classes(member: OrganizationMember = Depends(current_learner), db: Session = Depends(get_db)):
    return success(assignments.list_my_classes(db, member))


@router.get("/assignments")
def my_assignments(classId: uuid.UUID | None = None, member: OrganizationMember = Depends(current_learner), db: Session = Depends(get_db)):
    return success(assignments.list_my_assignments(db, member, classId))


@router.get("/assignments/{assignment_id}")
def open_assignment(assignment_id: uuid.UUID, member: OrganizationMember = Depends(current_learner), db: Session = Depends(get_db)):
    return success(assignments.open_assignment(db, member, assignment_id))


@router.post("/assignments/{assignment_id}/submission")
def submit(assignment_id: uuid.UUID, body: SubmitReq, member: OrganizationMember = Depends(current_learner), db: Session = Depends(get_db)):
    answers = [(a.item_id, a.selected_sign_id) for a in body.answers]
    return success(assignments.submit(db, member, assignment_id, body.attempt_no, answers), 201)


@router.get("/results")
def my_results(member: OrganizationMember = Depends(current_learner), db: Session = Depends(get_db)):
    return success(assignments.my_results(db, member))

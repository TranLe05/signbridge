import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.envelope import success
from app.db.database import get_db
from app.models.organization import OrganizationMember
from app.schemas.classroom import ChangeTeacherReq, CreateAssignmentReq, CreateClassReq, EnrollReq
from app.services import assignments, classes, results
from app.services.org_access import require_roles

router = APIRouter(tags=["classes"])
owner_only = require_roles("owner")
teacher_only = require_roles("teacher")
owner_or_teacher = require_roles("owner", "teacher")


def _class_out(db, c) -> dict:
    return {"classId": str(c.id), "name": c.name, "teacherMemberId": str(c.teacher_member_id) if c.teacher_member_id else None}


@router.get("/organizations/{org_id}/classes")
def list_classes(org_id: uuid.UUID, actor: OrganizationMember = Depends(owner_or_teacher), db: Session = Depends(get_db)):
    return success(results.list_classes(db, actor))


@router.post("/organizations/{org_id}/classes")
def create_class(org_id: uuid.UUID, body: CreateClassReq, actor: OrganizationMember = Depends(owner_or_teacher), db: Session = Depends(get_db)):
    return success(_class_out(db, classes.create_class(db, actor, body.name, body.teacher_member_id)), 201)


@router.patch("/organizations/{org_id}/classes/{class_id}")
def change_teacher(org_id: uuid.UUID, class_id: uuid.UUID, body: ChangeTeacherReq, actor: OrganizationMember = Depends(owner_only), db: Session = Depends(get_db)):
    cls = classes.change_teacher(db, actor, class_id, body.teacher_member_id)
    return success({"classId": str(cls.id), "teacherMemberId": str(cls.teacher_member_id) if cls.teacher_member_id else None})


@router.get("/organizations/{org_id}/classes/{class_id}/enrollments")
def list_enrollments(org_id: uuid.UUID, class_id: uuid.UUID, actor: OrganizationMember = Depends(owner_or_teacher), db: Session = Depends(get_db)):
    return success(classes.list_enrollments(db, actor, class_id))


@router.post("/organizations/{org_id}/classes/{class_id}/enrollments")
def enroll(org_id: uuid.UUID, class_id: uuid.UUID, body: EnrollReq, actor: OrganizationMember = Depends(owner_or_teacher), db: Session = Depends(get_db)):
    row = classes.enroll(db, actor, class_id, body.member_id)
    return success({"classId": str(row.class_id), "memberId": str(row.member_id)}, 201)


@router.delete("/organizations/{org_id}/classes/{class_id}/enrollments/{member_id}")
def unenroll(org_id: uuid.UUID, class_id: uuid.UUID, member_id: uuid.UUID, actor: OrganizationMember = Depends(owner_or_teacher), db: Session = Depends(get_db)):
    classes.unenroll(db, actor, class_id, member_id)
    return success({"classId": str(class_id), "memberId": str(member_id)})


@router.post("/organizations/{org_id}/classes/{class_id}/assignments")
def create_assignment(org_id: uuid.UUID, class_id: uuid.UUID, body: CreateAssignmentReq, actor: OrganizationMember = Depends(teacher_only), db: Session = Depends(get_db)):
    a = assignments.create_assignment(db, actor, class_id, body.category_id, body.title, body.due_at, body.max_attempts)
    total = len(assignments._items(db, a.id))
    return success({"assignmentId": str(a.id), "totalItems": total, "maxAttempts": a.max_attempts}, 201)


@router.get("/organizations/{org_id}/classes/{class_id}/results")
def class_results(org_id: uuid.UUID, class_id: uuid.UUID, actor: OrganizationMember = Depends(teacher_only), db: Session = Depends(get_db)):
    return success(results.class_results(db, actor, class_id))


@router.get("/organizations/{org_id}/progress")
def progress(org_id: uuid.UUID, days: int = Query(default=7), actor: OrganizationMember = Depends(owner_only), db: Session = Depends(get_db)):
    from app.core.errors import AppError, ErrorCode

    if days not in (7, 30):
        raise AppError(422, ErrorCode.VALIDATION_ERROR, "days must be 7 or 30")
    return success(results.org_progress(db, actor, days))

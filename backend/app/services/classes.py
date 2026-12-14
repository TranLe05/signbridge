from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.errors import AppError, ErrorCode, NotFoundError
from app.models.classroom import ClassEnrollment, Classroom
from app.models.organization import OrganizationMember
from app.models.user import User
from app.services.org_access import get_class_for


def _teacher_or_none(db: Session, org_id, teacher_member_id) -> OrganizationMember | None:
    if teacher_member_id is None:
        return None
    teacher = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.id == teacher_member_id,
            OrganizationMember.organization_id == org_id,
            OrganizationMember.role == "teacher",
        )
    )
    if teacher is None:
        raise NotFoundError("Teacher not found")  # công ty khác hoặc không phải giáo viên: 404
    if teacher.status != "active":
        raise AppError(409, ErrorCode.MEMBER_INACTIVE, "Teacher is not active")
    return teacher


def create_class(db: Session, actor: OrganizationMember, name: str, teacher_member_id=None) -> Classroom:
    if actor.role == "teacher":
        teacher_member_id = actor.id  # giáo viên tạo lớp thì tự là người phụ trách
    teacher = _teacher_or_none(db, actor.organization_id, teacher_member_id)
    cls = Classroom(organization_id=actor.organization_id, name=name.strip(), teacher_member_id=teacher.id if teacher else None)
    db.add(cls)
    db.commit()
    db.refresh(cls)
    return cls


def change_teacher(db: Session, actor: OrganizationMember, class_id, teacher_member_id) -> Classroom:
    cls = get_class_for(db, actor, class_id)
    teacher = _teacher_or_none(db, actor.organization_id, teacher_member_id)
    cls.teacher_member_id = teacher.id if teacher else None
    db.commit()
    db.refresh(cls)
    return cls


def teacher_info(db: Session, teacher_member_id) -> dict | None:
    if teacher_member_id is None:
        return None
    row = db.execute(
        select(OrganizationMember.id, OrganizationMember.email, User.display_name)
        .outerjoin(User, User.id == OrganizationMember.user_id)
        .where(OrganizationMember.id == teacher_member_id)
    ).first()
    if row is None:
        return None
    return {"memberId": str(row[0]), "email": row[1], "displayName": row[2]}


def learner_counts(db: Session, org_id) -> dict:
    rows = db.execute(
        select(ClassEnrollment.class_id, func.count())
        .join(OrganizationMember, OrganizationMember.id == ClassEnrollment.member_id)
        .where(
            ClassEnrollment.organization_id == org_id,
            ClassEnrollment.removed_at.is_(None),
            OrganizationMember.status == "active",
        )
        .group_by(ClassEnrollment.class_id)
    ).all()
    return {cid: n for cid, n in rows}


# ---------- ghi danh ----------
def list_enrollments(db: Session, actor: OrganizationMember, class_id) -> list[dict]:
    cls = get_class_for(db, actor, class_id)
    rows = db.execute(
        select(OrganizationMember, User.display_name)
        .join(ClassEnrollment, ClassEnrollment.member_id == OrganizationMember.id)
        .outerjoin(User, User.id == OrganizationMember.user_id)
        .where(ClassEnrollment.class_id == cls.id, ClassEnrollment.removed_at.is_(None))
        .order_by(OrganizationMember.email.asc())
    ).all()
    return [
        {"memberId": str(m.id), "email": m.email, "displayName": name, "status": m.status} for m, name in rows
    ]


def enroll(db: Session, actor: OrganizationMember, class_id, member_id) -> ClassEnrollment:
    cls = get_class_for(db, actor, class_id)
    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.id == member_id,
            OrganizationMember.organization_id == actor.organization_id,  # công ty khác -> 404
            OrganizationMember.role == "learner",
        )
    )
    if member is None:
        raise NotFoundError("Learner not found")
    if member.status != "active":
        raise AppError(409, ErrorCode.MEMBER_INACTIVE, "Learner is not active")

    row = db.scalar(
        select(ClassEnrollment).where(ClassEnrollment.class_id == cls.id, ClassEnrollment.member_id == member.id)
    )
    if row is not None:
        if row.removed_at is None:
            raise AppError(409, ErrorCode.ALREADY_ENROLLED, "Learner is already in this class")
        row.removed_at = None  # ghi danh lại: dùng lại dòng cũ (unique class_id, member_id)
    else:
        row = ClassEnrollment(organization_id=actor.organization_id, class_id=cls.id, member_id=member.id)
        db.add(row)
    db.commit()
    return row


def unenroll(db: Session, actor: OrganizationMember, class_id, member_id) -> None:
    from app.core.security import now_utc

    cls = get_class_for(db, actor, class_id)
    result = db.execute(
        update(ClassEnrollment)
        .where(
            ClassEnrollment.class_id == cls.id,
            ClassEnrollment.member_id == member_id,
            ClassEnrollment.removed_at.is_(None),
        )
        .values(removed_at=now_utc())
    )
    if result.rowcount == 0:
        raise NotFoundError("Learner is not enrolled in this class")
    db.commit()  # không giải phóng suất: suất chỉ trả khi admin ngừng học viên

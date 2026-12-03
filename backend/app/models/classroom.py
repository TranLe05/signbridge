import uuid

from sqlalchemy import (
    Boolean, CheckConstraint, Column, DateTime, ForeignKey, ForeignKeyConstraint,
    Integer, String, UniqueConstraint, Uuid,
)
from sqlalchemy.sql import func

from app.db.database import Base


def _pk():
    return Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)


def _fk(target: str, **kw):
    return Column(Uuid(as_uuid=True), ForeignKey(target), **kw)


def _uuid(**kw):
    return Column(Uuid(as_uuid=True), **kw)


def _created():
    return Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


def _tenant_fk(column: str, table: str):
    """Khóa ngoại kép: dòng con và dòng cha phải cùng công ty."""
    return ForeignKeyConstraint(
        [column, "organization_id"], [f"{table}.id", f"{table}.organization_id"]
    )


class OrganizationInvitation(Base):
    __tablename__ = "organization_invitations"
    __table_args__ = (_tenant_fk("member_id", "organization_members"),)

    id = _pk()
    organization_id = _fk("organizations.id", nullable=False, index=True)
    member_id = _uuid(nullable=False, index=True)
    token_hash = Column(String(64), unique=True, nullable=False)  # chỉ lưu hash
    expires_at = Column(DateTime(timezone=True), nullable=False)
    accepted_at = Column(DateTime(timezone=True), nullable=True)
    created_at = _created()


class Classroom(Base):
    __tablename__ = "classes"
    __table_args__ = (
        UniqueConstraint("id", "organization_id", name="uq_class_id_org"),
        _tenant_fk("teacher_member_id", "organization_members"),
    )

    id = _pk()
    organization_id = _fk("organizations.id", nullable=False, index=True)
    name = Column(String(200), nullable=False)
    teacher_member_id = _uuid(nullable=True, index=True)
    created_at = _created()


class ClassEnrollment(Base):
    __tablename__ = "class_enrollments"
    __table_args__ = (
        UniqueConstraint("class_id", "member_id", name="uq_enrollment_class_member"),
        _tenant_fk("class_id", "classes"),
        _tenant_fk("member_id", "organization_members"),
    )

    id = _pk()
    organization_id = _fk("organizations.id", nullable=False, index=True)
    class_id = _uuid(nullable=False)
    member_id = _uuid(nullable=False, index=True)
    removed_at = Column(DateTime(timezone=True), nullable=True)  # null = đang học
    created_at = _created()


class Assignment(Base):
    __tablename__ = "assignments"
    __table_args__ = (
        CheckConstraint("max_attempts BETWEEN 1 AND 3", name="ck_assignment_max_attempts"),
        _tenant_fk("class_id", "classes"),
    )

    id = _pk()
    organization_id = _fk("organizations.id", nullable=False, index=True)
    class_id = _uuid(nullable=False, index=True)
    category_id = _fk("sign_categories.id", nullable=False)
    title = Column(String(200), nullable=False)
    due_at = Column(DateTime(timezone=True), nullable=True)
    max_attempts = Column(Integer, nullable=False, default=3, server_default="3")
    created_at = _created()  # ngày giao


class AssignmentItem(Base):
    __tablename__ = "assignment_items"
    __table_args__ = (UniqueConstraint("assignment_id", "sign_id", name="uq_item_assignment_sign"),)

    id = _pk()
    assignment_id = _fk("assignments.id", nullable=False)
    sign_id = _fk("signs.id", nullable=False)
    position = Column(Integer, nullable=False)


class Submission(Base):
    __tablename__ = "submissions"
    __table_args__ = (
        UniqueConstraint("assignment_id", "member_id", "attempt_no", name="uq_submission_attempt"),
        CheckConstraint("attempt_no >= 1", name="ck_submission_attempt_no"),
    )

    id = _pk()
    assignment_id = _fk("assignments.id", nullable=False)
    member_id = _fk("organization_members.id", nullable=False, index=True)
    attempt_no = Column(Integer, nullable=False)
    score = Column(Integer, nullable=False)
    completed_at = _created()


class SubmissionAnswer(Base):
    __tablename__ = "submission_answers"
    __table_args__ = (UniqueConstraint("submission_id", "item_id", name="uq_answer_submission_item"),)

    id = _pk()
    submission_id = _fk("submissions.id", nullable=False)
    item_id = _fk("assignment_items.id", nullable=False)
    selected_sign_id = _fk("signs.id", nullable=False)
    correct = Column(Boolean, nullable=False)
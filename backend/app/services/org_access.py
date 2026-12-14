import uuid

from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.errors import AppError, ErrorCode, NotFoundError
from app.db.database import get_db
from app.models.classroom import Classroom
from app.models.organization import OrganizationMember
from app.models.user import User


def require_roles(*roles: str):
    """Dependency cho route có {org_id}. Trả về OrganizationMember của người gọi."""

    def dependency(
        org_id: uuid.UUID,
        user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ) -> OrganizationMember:
        member = db.scalar(
            select(OrganizationMember).where(
                OrganizationMember.organization_id == org_id,
                OrganizationMember.user_id == user.id,
                OrganizationMember.status == "active",
            )
        )
        if member is None:
            raise NotFoundError("Organization not found")
        if roles and member.role not in roles:
            raise AppError(403, ErrorCode.FORBIDDEN, "You do not have permission for this action")
        return member

    return dependency


def current_learner(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrganizationMember:
    """Dùng cho /me/...: học viên active đã gắn tài khoản (đã nhận lời mời)."""
    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.user_id == user.id,
            OrganizationMember.role == "learner",
            OrganizationMember.status == "active",
        )
    )
    if member is None:
        raise NotFoundError("You are not an active learner of any organization")
    return member


def get_class_for(db: Session, actor: OrganizationMember, class_id: uuid.UUID, *, owner_allowed: bool = True) -> Classroom:
    """Lớp phải thuộc công ty của actor (nếu không: 404). Giáo viên chỉ được lớp mình phụ trách (nếu không: 403)."""
    cls = db.scalar(
        select(Classroom).where(Classroom.id == class_id, Classroom.organization_id == actor.organization_id)
    )
    if cls is None:
        raise NotFoundError("Class not found")
    if actor.role == "owner":
        if not owner_allowed:
            raise AppError(403, ErrorCode.FORBIDDEN, "Only the class teacher can do this")
    elif cls.teacher_member_id != actor.id:
        raise AppError(403, ErrorCode.FORBIDDEN, "You are not the teacher of this class")
    return cls

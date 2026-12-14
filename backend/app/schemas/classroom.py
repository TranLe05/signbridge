import uuid
from datetime import datetime
from typing import Literal, Optional

from pydantic import EmailStr, Field, field_validator

from app.schemas.common import CamelModel


class EmailReq(CamelModel):
    email: EmailStr


class AcceptInvitationReq(CamelModel):
    token: str = Field(min_length=20, max_length=200)


class CreateClassReq(CamelModel):
    name: str = Field(min_length=1, max_length=200)
    teacher_member_id: Optional[uuid.UUID] = None

    @field_validator("name")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("name must not be blank")
        return v


class ChangeTeacherReq(CamelModel):
    teacher_member_id: Optional[uuid.UUID] = None  # null = bỏ phân công


class EnrollReq(CamelModel):
    member_id: uuid.UUID


class CreateAssignmentReq(CamelModel):
    category_id: uuid.UUID
    title: str = Field(min_length=1, max_length=200)
    due_at: Optional[datetime] = None
    max_attempts: int = Field(default=3, ge=1, le=3)  # giáo viên chọn 1, 2 hoặc 3 lần


class AnswerIn(CamelModel):
    item_id: uuid.UUID
    selected_sign_id: uuid.UUID


class SubmitReq(CamelModel):
    attempt_no: int = Field(ge=1)
    answers: list[AnswerIn] = Field(min_length=1)


ProgressDays = Literal[7, 30]

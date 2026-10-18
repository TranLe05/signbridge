from typing import Literal, Optional

from pydantic import Field, field_validator

from app.schemas.catalog import MotionOut
from app.schemas.common import CamelModel

TokenStatus = Literal["resolved", "unknown_token", "missing_sign", "missing_motion"]


class TextToSignReq(CamelModel):
    text: str = Field(max_length=500)
    region: Optional[str] = Field(default=None, max_length=20)

    @field_validator("text")
    @classmethod
    def _not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("text must not be blank")
        return v


class TokenOut(CamelModel):
    text: str
    status: TokenStatus
    match_type: Optional[Literal["exact", "alias", "loose"]] = None
    sign_id: Optional[str] = None
    word: Optional[str] = None
    gloss: Optional[str] = None
    motion: Optional[MotionOut] = None


class SequenceSummary(CamelModel):
    total: int
    resolved: int
    unknown_token: int
    missing_sign: int
    missing_motion: int
    complete: bool


class TextToSignOut(CamelModel):
    text: str
    tokens: list[TokenOut]
    sequence: list[MotionOut]      # chỉ các token resolved, theo thứ tự câu, FE phát lần lượt
    summary: SequenceSummary
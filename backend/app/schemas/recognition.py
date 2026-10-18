import uuid
from typing import Optional

from pydantic import Field, field_validator, model_validator

from app.schemas.common import CamelModel


class FeedbackReq(CamelModel):
    prediction_id: str = Field(min_length=1, max_length=100)
    predicted_sign_id: Optional[uuid.UUID] = None
    label: str = Field(max_length=150)
    confidence: Optional[float] = Field(default=None, ge=0, le=1)
    is_correct: bool
    corrected_label: Optional[str] = Field(default=None, max_length=150)
    model_version: Optional[str] = Field(default=None, max_length=50)
    preprocessing_version: Optional[str] = Field(default=None, max_length=50)

    @field_validator("label")
    @classmethod
    def _label_not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("label must not be blank")
        return v

    @model_validator(mode="after")
    def _corrected_only_when_wrong(self):
        if self.is_correct and self.corrected_label:
            raise ValueError("correctedLabel is only allowed when isCorrect is false")
        return self
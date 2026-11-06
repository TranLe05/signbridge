import uuid
from datetime import datetime
from typing import Annotated, List, Literal, Optional

from pydantic import BeforeValidator, Field

from app.schemas.common import CamelModel

Purpose = Literal["storage", "qa_review", "training", "commercial", "motion_publication"]


def _normalize_purpose(v):
    return "commercial" if v == "commercial_use" else v


PurposeIn = Annotated[Purpose, BeforeValidator(_normalize_purpose)]



class ConsentItem(CamelModel):
    purpose: PurposeIn = Field(..., description="storage | qa_review | training | commercial")
    granted: bool


# tạo contribution & lịch sử 

class ContributionCreateReq(CamelModel):
    sign_id: uuid.UUID
    client_request_id: Optional[str] = Field(default=None, max_length=64)
    region: Optional[str] = Field(default=None, max_length=20)


class ContributionOut(CamelModel):
    id: str
    sign_id: str
    status: str
    lifecycle_status: str
    has_media: bool
    region: Optional[str] = None
    client_request_id: Optional[str] = None
    created_at: datetime


# upload media 
class MediaPresignReq(CamelModel):
    content_type: str = "video/mp4"
    size_bytes: Optional[int] = Field(default=None, gt=0)


class MediaPresignOut(CamelModel):
    upload_url: str
    media_id: str
    object_key: str
    method: str = "PUT"
    headers: dict[str, str] = {}
    expires_in: int


class MediaCompleteReq(CamelModel):
    media_id: Optional[uuid.UUID] = None  # bỏ trống = media raw mới nhất
    sha256: Optional[str] = Field(default=None, pattern=r"^[0-9a-fA-F]{64}$")


# consents 
class ConsentUpdateReq(CamelModel):
    consents: List[ConsentItem] = Field(min_length=1)
    policy_version: Optional[str] = Field(default=None, max_length=30)

# review 
class ReviewCreateReq(CamelModel):
    client_request_id: Optional[str] = Field(default=None, min_length=1, max_length=64)
    quality_rating: Optional[int] = Field(default=None, ge=1, le=5)
    meaning_correct: Optional[bool] = None
    proposed_meaning: Optional[str] = Field(default=None, max_length=500)
    status: Literal["accepted", "rejected"]
    reason: Optional[str] = Field(default=None, max_length=2000)


# dashboard
class DataSummaryOut(CamelModel):
    uploaded: int
    qa_accepted: int
    training_eligible: int
    commercial_use_eligible: int
from datetime import datetime

from app.schemas.common import CamelModel


class CategoryOut(CamelModel):
    id: str
    slug: str
    name: str
    description: str | None
    sort_order: int


class MotionOut(CamelModel):
    id: str
    sign_id: str
    region: str
    skeleton_version: str
    motion_version: str
    asset_uri: str
    clip_name: str
    duration_ms: int
    sample_rate: int
    entry_pose_key: str | None
    exit_pose_key: str | None
    face_track: bool
    validation_status: str


class SignListItem(CamelModel):
    #Dung cho danh sach (khong tra motion, tra it truong hon cho nhanh)
    id: str
    key: str
    word: str
    gloss: str
    category: CategoryOut
    region: str
    has_regional_variant: bool
    validation_status: str


class SignDetail(SignListItem):
    #Dung cho trang chi tiet: co them description + toan bo motion cua sign nay
    description: str | None
    source: str
    created_at: datetime
    motions: list[MotionOut]

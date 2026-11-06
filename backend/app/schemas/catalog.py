from datetime import datetime

from app.schemas.common import CamelModel


class CategoryOut(CamelModel):
    id: str
    slug: str
    name: str
    description: str | None
    sort_order: int
    learning_free: bool = True      # False = học chủ đề này cần Pro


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
    format_meta: dict | None = None
    asset_url: str | None = None   # URL tải trực tiếp pose JSON / glb   


class SignListItem(CamelModel):
    id: str
    key: str
    word: str
    gloss: str
    category: CategoryOut
    region: str
    has_regional_variant: bool
    validation_status: str


class SignDetail(SignListItem):
    description: str | None
    source: str
    created_at: datetime
    motions: list[MotionOut]

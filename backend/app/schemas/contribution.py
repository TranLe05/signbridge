from datetime import datetime
from typing import List, Optional
from pydantic import Field

from app.schemas.common import CamelModel

# ==========================================
# 0. ĐỊNH NGHĨA CÁC ITEM DÙNG CHUNG TRƯỚC
# ==========================================
class ConsentItem(CamelModel):
    purpose: str = Field(..., description="Ex: 'training' or 'commercial_use'")
    granted: bool


# 1. TẠO CONTRIBUTION & LỊCH SỬ
class ContributionCreateReq(CamelModel):
    sign_id: str

class ContributionOut(CamelModel):
    id: str
    sign_id: str
    status: str  # pending, accepted, rejected
    has_media: bool
    created_at: datetime
    # FE cần hiển thị các quyền user đã cấp,nếu chỉ cần hiện status pending/accepted thì k cần truyền consents xuống FE, FE chỉ cần hiển thị status là đủ
    # consents: List[ConsentItem] = [] 


# 2. UPLOAD MEDIA
class MediaPresignOut(CamelModel):
    upload_url: str


# 3. CONSENTS (Quyền riêng tư)
class ConsentUpdateReq(CamelModel):
    consents: List[ConsentItem]


# 4. REVIEW (Kiểm duyệt)
class ReviewCreateReq(CamelModel):
    status: str = Field(..., description="accepted or rejected")
    reason: Optional[str] = Field(default=None, description="Reason rejected or blank for accepted")


# 5. DASHBOARD THỐNG KÊ (GET /me/data-summary)
class DataSummaryOut(CamelModel):
    uploaded: int
    qa_accepted: int
    training_eligible: int
    commercial_use_eligible: int
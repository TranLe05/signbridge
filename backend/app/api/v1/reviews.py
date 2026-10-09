import uuid
from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.envelope import success
from app.core.errors import AppError, ErrorCode, NotFoundError
from app.db.database import get_db
from app.models.user import User
from app.models.contribution import Contribution, ContributionReview
from app.models.flywheel import PointLedger
from app.schemas.contribution import ReviewCreateReq

router = APIRouter()

def get_current_qa(current_user: User = Depends(get_current_user)):
    if current_user.role != "qa":
        raise AppError(403, ErrorCode.FORBIDDEN, "Requires QA role")
    return current_user

@router.get("/queue")
def get_review_queue(db: Session = Depends(get_db), qa: User = Depends(get_current_qa)):
    stmt = select(Contribution).where(
        Contribution.status == "pending", Contribution.has_media == True, Contribution.user_id != qa.id
    ).limit(10)
    rows = db.scalars(stmt).all()
    # Tạm trả id để FE dùng
    return success([{"id": str(r.id), "signId": str(r.sign_id), "status": r.status} for r in rows])

@router.post("/{contrib_id}/reviews")
def submit_review(
    contrib_id: uuid.UUID,
    req: ReviewCreateReq,
    db: Session = Depends(get_db),
    qa: User = Depends(get_current_qa)
):
    contrib = db.get(Contribution, contrib_id)
    if not contrib: raise NotFoundError("Contribution not found")
    if contrib.status != "pending": raise AppError(400, "INVALID_STATE", "Only pending contributions can be reviewed")

    # 1. Đổi Status
    contrib.status = req.status
    contrib.reviewed_at = func.now()

    # 2. Ghi lại lịch sử Review
    db.add(ContributionReview(
        contribution_id=contrib.id, reviewer_id=qa.id,
        kind="qa", decision="approve" if req.status == "accepted" else "reject", reason=req.reason
    ))

    # 3. TRANSACTION CỘNG ĐIỂM (Chỉ cộng khi accepted)
    if req.status == "accepted":
        db.add(PointLedger(
            user_id=contrib.user_id, contribution_id=contrib.id,
            delta=10, reason="qa_accepted" # Cộng cứng 10 điểm theo spec
        ))

    db.commit() # Lưu tất cả cùng 1 lúc 
    return success({"message": "Review submitted successfully"})
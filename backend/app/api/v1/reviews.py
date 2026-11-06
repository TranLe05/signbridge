import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.envelope import success
from app.core.errors import AppError, ErrorCode, NotFoundError
from app.core.security import now_utc
from app.db.database import get_db
from app.models.contribution import Contribution, ContributionReview
from app.models.flywheel import PointLedger
from app.models.user import User
from app.schemas.contribution import ReviewCreateReq
from app.services.eligibility import missing_required_consents

router = APIRouter()          
contrib_router = APIRouter()  
REVIEWABLE = ("uploaded", "in_review")


def get_current_qa(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "qa":
        raise AppError(403, ErrorCode.FORBIDDEN, "Requires QA role")
    return current_user


@router.get("/queue")
def get_review_queue(
    limit: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
    qa: User = Depends(get_current_qa),
):
    already_reviewed = select(ContributionReview.id).where(
        ContributionReview.contribution_id == Contribution.id,
        ContributionReview.reviewer_id == qa.id,
        ContributionReview.kind == "qa",
    )
    stmt = (
        select(Contribution)
        .where(
            Contribution.status.in_(REVIEWABLE),
            Contribution.user_id != qa.id,
            ~already_reviewed.exists(),
        )
        .order_by(Contribution.submitted_at)
        .limit(limit)
    )
    rows = db.scalars(stmt).all()
    return success([
        {"id": str(r.id), "signId": str(r.sign_id), "status": "pending",
         "lifecycleStatus": r.status, "submittedAt": r.submitted_at}
        for r in rows
    ])


def _submit_review(contrib_id: uuid.UUID, req: ReviewCreateReq, db: Session, qa: User):
    # Khóa dòng contribution: 2 QA bấm cùng lúc thì người sau thấy status đã đổi.
    contrib = db.scalar(
        select(Contribution).where(Contribution.id == contrib_id).with_for_update(of=Contribution)
    )
    if contrib is None:
        raise NotFoundError("Contribution not found")
    if contrib.user_id == qa.id:
        raise AppError(403, ErrorCode.FORBIDDEN, "Cannot review your own contribution")
    if contrib.status not in REVIEWABLE:
        raise AppError(409, "INVALID_STATE", "Contribution is not waiting for review")

    # Chỉ khi DUYỆT mới cần đủ đồng ý; từ chối thì vẫn cho phép.
    if req.status == "accepted":
        missing = missing_required_consents(db, contrib.id)
        if missing:
            raise AppError(
                409, ErrorCode.CONSENT_REQUIRED,
                "Contributor has not granted or has withdrawn the required consents",
                {"missing": missing},
            )

    # Tuần tự hóa mọi review của cùng một người đóng góp (giới hạn pilot đếm theo user)
    db.scalar(select(User.id).where(User.id == contrib.user_id).with_for_update())
    contrib.status = req.status
    contrib.reviewed_at = now_utc()
    db.add(ContributionReview(
        contribution_id=contrib.id,
        reviewer_id=qa.id,
        kind="qa",
        decision="approve" if req.status == "accepted" else "reject",
        reason=req.reason,
    ))

    points_awarded = 0
    if req.status == "accepted":
        accepted_before = db.scalar(
            select(func.count(Contribution.id)).where(
                Contribution.user_id == contrib.user_id,
                Contribution.status == "accepted",
                Contribution.id != contrib.id,
            )
        ) or 0
        # Quá ngưỡng pilot: vẫn accepted nhưng KHÔNG ghi ledger (delta=0 bị CHECK chặn).
        if accepted_before < settings.MAX_ACCEPTED_PER_PILOT:
            points_awarded = settings.POINTS_PER_ACCEPTED
            db.add(PointLedger(
                user_id=contrib.user_id, contribution_id=contrib.id,
                delta=points_awarded, reason="qa_accepted",
            ))

    try:
        db.commit()  # status + review + ledger cùng 1 transaction
    except IntegrityError:
        db.rollback()
        raise AppError(409, "CONFLICT", "This contribution was already reviewed")

    return success({"message": "Review submitted successfully", "status": req.status, "pointsAwarded": points_awarded})
@contrib_router.post("/{contrib_id}/reviews")
def submit_review(    
    contrib_id: uuid.UUID,
    req: ReviewCreateReq,
    db: Session = Depends(get_db),
    qa: User = Depends(get_current_qa),
):
    return _submit_review(contrib_id, req, db, qa)


# Path cũ, giữ tạm cho FE chưa đổi.
@router.post("/{contrib_id}/reviews", deprecated=True)
def submit_review_legacy(
    contrib_id: uuid.UUID,
    req: ReviewCreateReq,
    db: Session = Depends(get_db),
    qa: User = Depends(get_current_qa),
):
    return _submit_review(contrib_id, req, db, qa)
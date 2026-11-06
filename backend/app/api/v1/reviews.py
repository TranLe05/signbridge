import uuid

from fastapi import APIRouter, Depends, Query, Header
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.envelope import success
from app.core.errors import AppError, ErrorCode, NotFoundError
from app.core.security import now_utc
from app.db.database import get_db
from app.models.contribution import Contribution, ContributionReview, ContributionMedia, ConsentRecord
from app.models.flywheel import PointLedger
from app.models.user import User
from app.schemas.contribution import ReviewCreateReq
from app.services.eligibility import missing_required_consents
from app.services import storage_service
from app.core.idempotency import clean_key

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
    exclude: list[uuid.UUID] = Query(default=[], max_length=100),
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
            Contribution.id.not_in(exclude),
        )
        .order_by(Contribution.submitted_at)
        .limit(limit)
    )
    for purpose in ('storage', 'qa_review'):
        granted = (select(ConsentRecord.granted)
            .where(ConsentRecord.contribution_id == Contribution.id, ConsentRecord.purpose == purpose)
            .order_by(ConsentRecord.version.desc()).limit(1).correlate(Contribution).scalar_subquery())
        stmt = stmt.where(granted.is_(True))
    rows = db.scalars(stmt).all()
    return success([
        {"id": str(r.id), "signId": str(r.sign_id), "status": "pending",
         "lifecycleStatus": r.status, "submittedAt": r.submitted_at}
        for r in rows
    ])


@router.get('/{contrib_id}/media')
def review_media(contrib_id: uuid.UUID, db: Session = Depends(get_db), qa: User = Depends(get_current_qa)):
    contrib = db.get(Contribution, contrib_id)
    if contrib is None or contrib.user_id == qa.id:
        raise NotFoundError('Contribution not found')
    if contrib.status not in REVIEWABLE or missing_required_consents(db, contrib.id):
        raise AppError(409, ErrorCode.CONSENT_REQUIRED, 'Video is no longer available for review')
    media = db.scalar(select(ContributionMedia).where(ContributionMedia.contribution_id == contrib.id,
        ContributionMedia.kind == 'raw', ContributionMedia.upload_completed_at.is_not(None))
        .order_by(ContributionMedia.created_at.desc()).limit(1))
    if media is None:
        raise NotFoundError('Uploaded media not found')
    return success({'contributionId': str(contrib.id), 'meaning': contrib.sign.word,
        'videoUrl': storage_service.presign_get(media.object_key, min(settings.PRESIGN_TTL_SECONDS, 300))})


def _submit_review(contrib_id: uuid.UUID, req: ReviewCreateReq, db: Session, qa: User, request_key: str | None = None):
    # Khóa dòng contribution: 2 QA bấm cùng lúc thì người sau thấy status đã đổi.
    contrib = db.scalar(
        select(Contribution).where(Contribution.id == contrib_id).with_for_update(of=Contribution)
    )
    if contrib is None:
        raise NotFoundError("Contribution not found")
    if contrib.user_id == qa.id:
        raise AppError(403, ErrorCode.FORBIDDEN, "Cannot review your own contribution")
    key = clean_key(req.client_request_id or request_key)
    fingerprint = req.model_dump(exclude={'client_request_id'})
    if key:
        previous = db.scalar(select(ContributionReview).where(ContributionReview.contribution_id == contrib.id,
            ContributionReview.reviewer_id == qa.id, ContributionReview.kind == 'qa'))
        if previous and (previous.evidence or {}).get('clientRequestId') == key:
            if previous.evidence.get('request') != fingerprint:
                raise AppError(409, ErrorCode.IDEMPOTENCY_KEY_REUSED, 'Review payload changed')
            response = success({'id': str(previous.id), 'createdAt': previous.created_at,
                'status': 'accepted' if previous.decision == 'approve' else 'rejected',
                'pointsAwarded': previous.evidence.get('pointsAwarded', 0)})
            response.headers['Idempotent-Replayed'] = 'true'
            return response
    if contrib.status not in REVIEWABLE:
        raise AppError(409, "INVALID_STATE", "Contribution is not waiting for review")

    # Chỉ khi DUYỆT mới cần đủ đồng ý; từ chối thì vẫn cho phép.
    if req.status == "accepted":
        if req.meaning_correct is False or (req.quality_rating is not None and req.quality_rating < 3):
            raise AppError(422, ErrorCode.VALIDATION_ERROR, "Approval requires correct meaning and sufficient quality")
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
    review = ContributionReview(
        contribution_id=contrib.id,
        reviewer_id=qa.id,
        kind="qa",
        decision="approve" if req.status == "accepted" else "reject",
        reason=req.reason,
        evidence={"clientRequestId": key, "request": fingerprint},
    )
    db.add(review)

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

    review.evidence = {**review.evidence, 'pointsAwarded': points_awarded}
    try:
        db.commit()  # status + review + ledger cùng 1 transaction
    except IntegrityError:
        db.rollback()
        raise AppError(409, "CONFLICT", "This contribution was already reviewed")

    return success({"id": str(review.id), "createdAt": review.created_at, "message": "Review submitted successfully", "status": req.status, "pointsAwarded": points_awarded})
@contrib_router.post("/{contrib_id}/reviews")
def submit_review(    
    contrib_id: uuid.UUID,
    req: ReviewCreateReq,
    db: Session = Depends(get_db),
    qa: User = Depends(get_current_qa),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    return _submit_review(contrib_id, req, db, qa, idempotency_key)


# Path cũ, giữ tạm cho FE chưa đổi.
@router.post("/{contrib_id}/reviews", deprecated=True)
def submit_review_legacy(
    contrib_id: uuid.UUID,
    req: ReviewCreateReq,
    db: Session = Depends(get_db),
    qa: User = Depends(get_current_qa),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    return _submit_review(contrib_id, req, db, qa, idempotency_key)
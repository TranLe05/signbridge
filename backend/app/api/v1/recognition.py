from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.envelope import success
from app.core.errors import AppError, ErrorCode, NotFoundError
from app.core.rate_limit import RateLimiter
from app.db.database import get_db
from app.models.catalog import Sign
from app.models.recognition import RecognitionFeedback
from app.models.user import User
from app.schemas.recognition import FeedbackReq

router = APIRouter(prefix="/recognition", tags=["recognition"])
limit_feedback = RateLimiter("recognition:feedback", limit=60, window_seconds=60)


@router.post("/feedback", dependencies=[Depends(limit_feedback)])
def submit_feedback(
    req: FeedbackReq,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):

    user_id = current_user.id
    if req.predicted_sign_id and db.get(Sign, req.predicted_sign_id) is None:
        raise NotFoundError("Predicted sign not found")

    values = dict(
        predicted_sign_id=req.predicted_sign_id,
        label=req.label,
        confidence=req.confidence,
        is_correct=req.is_correct,
        corrected_label=(req.corrected_label or "").strip() or None,
        model_version=req.model_version,
        preprocessing_version=req.preprocessing_version,
    )

    for _ in range(2):
        row = db.scalar(select(RecognitionFeedback).where(
            RecognitionFeedback.user_id == user_id,
            RecognitionFeedback.prediction_id == req.prediction_id,
        ))
        created = row is None
        if created:
            row = RecognitionFeedback(user_id=user_id, prediction_id=req.prediction_id, **values)
            db.add(row)
        else:
            for k, v in values.items():
                setattr(row, k, v)
        try:
            db.commit()
            break
        except IntegrityError:  
            db.rollback()
    else:
        raise AppError(409, ErrorCode.CONFLICT, "Feedback was submitted concurrently, please retry")

    return success(
        {"id": str(row.id), "predictionId": row.prediction_id, "isCorrect": row.is_correct, "created": created},
        status_code=201 if created else 200,
    )
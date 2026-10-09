from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.envelope import success
from app.core.errors import AppError, ErrorCode
from app.db.database import get_db
from app.models.user import User
from app.schemas.auth import UpdateProfileRequest
from app.services import auth_service
from app.services.eligibility import eligibility
from app.models.contribution import Contribution
from sqlalchemy import select, func

router = APIRouter(tags=["profile"])


def build_me_payload(user: User) -> dict:
    return {"user": auth_service.to_summary(user)}


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    return success(build_me_payload(current_user))


@router.patch("/me")
def update_me(
    body: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    changes = {name: getattr(body, name) for name in body.model_fields_set}
    if not changes:
        raise AppError(422, ErrorCode.VALIDATION_ERROR, "No profile field to update")

    errors = []
    region = changes.get("preferred_region")
    if region is not None and region not in settings.supported_regions:
        errors.append(
            {
                "field": "preferredRegion",
                "message": f"Must be one of: {', '.join(settings.supported_regions)}",
            }
        )

    mode = changes.get("user_mode")
    if mode is not None:
        allowed = settings.allowed_user_modes
        if not allowed:
            errors.append({"field": "userMode", "message": "userMode is not configurable yet"})
        elif mode not in allowed:
            errors.append({"field": "userMode", "message": f"Must be one of: {', '.join(allowed)}"})

    if errors:
        raise AppError(422, ErrorCode.VALIDATION_ERROR, "Request validation failed", errors)

    for name, value in changes.items():
        setattr(current_user, name, value)
    db.commit()
    db.refresh(current_user)
    return success(build_me_payload(current_user))


@router.get("/me/data-summary")
def get_data_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # 1. Đếm nhanh Uploaded & Accepted bằng SQL trực tiếp 
    uploaded = db.scalar(select(func.count(Contribution.id)).where(
        Contribution.user_id == current_user.id, Contribution.has_media == True
    )) or 0
    
    qa_accepted = db.scalar(select(func.count(Contribution.id)).where(
        Contribution.user_id == current_user.id, Contribution.status == "accepted"
    )) or 0

    # 2. Lấy các record accepted ra để nhờ eligibility.py đếm xem có đủ điều kiện Train/Commercial không
    accepted_contribs = db.scalars(select(Contribution).where(
        Contribution.user_id == current_user.id, Contribution.status == "accepted"
    )).all()

    training_eligible = 0
    commercial_eligible = 0

    for c in accepted_contribs:
        elig = eligibility(db, c) 
        if elig["trainingEligible"]: training_eligible += 1
        if elig["commercialEligible"]: commercial_eligible += 1

    return success({
        "uploaded": uploaded,
        "qaAccepted": qa_accepted,
        "trainingEligible": training_eligible,
        "commercialUseEligible": commercial_eligible
    })
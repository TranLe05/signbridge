from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.envelope import success
from app.core.errors import AppError, ErrorCode
from app.db.database import get_db
from app.models.user import User
from app.schemas.auth import UpdateProfileRequest
from app.schemas.contribution import DataSummaryOut
from app.services import auth_service
from app.services.access import feature_summary
from app.services.eligibility import data_summary
from app.services.entitlements import build_entitlement_summary
from app.services.organizations import org_pro_until
from app.services.points import get_balance

router = APIRouter(tags=["profile"])



@router.get("/me/entitlements")
def get_entitlements(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    summary = build_entitlement_summary(
        reward_pro_until=current_user.reward_pro_until,
        contribution_points=max(0, get_balance(db, current_user.id)),
        paid_pro_until=current_user.paid_pro_until,
        org_pro_until=org_pro_until(db, current_user.id),
    )
    summary["features"] = feature_summary(summary["accessLevel"] == "pro")
    response = success(summary)
    response.headers["Cache-Control"] = "no-store"
    return response


def build_me_payload(user: User, db: Session) -> dict:
    return {"user": auth_service.to_summary(user, db)}

@router.get("/me")
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return success(build_me_payload(current_user, db))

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
    return success(build_me_payload(current_user, db))


@router.get("/me/data-summary")
def get_data_summary(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = data_summary(db, current_user.id)
    return success(DataSummaryOut(
        uploaded=s["uploaded"], qa_accepted=s["qaAccepted"],
        training_eligible=s["trainingEligible"], commercial_use_eligible=s["commercialUseEligible"],
    ))

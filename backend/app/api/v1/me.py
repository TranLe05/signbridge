from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.envelope import success
from app.core.errors import AppError, ErrorCode
from app.db.database import get_db
from app.models.user import User
from app.models.flywheel import PointLedger
from app.services.entitlements import build_entitlement_summary
from app.schemas.auth import UpdateProfileRequest
from app.services import auth_service
from app.services.eligibility import data_summary
from app.schemas.contribution import DataSummaryOut


router = APIRouter(tags=["profile"])


@router.get("/me/entitlements")
def get_entitlements(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    points = db.scalar(
        select(func.coalesce(func.sum(PointLedger.delta), 0)).where(
            PointLedger.user_id == current_user.id
        )
    )
    response = success(build_entitlement_summary(current_user.reward_pro_until, int(points or 0), paid_pro_until=current_user.paid_pro_until))
    response.headers["Cache-Control"] = "no-store"
    return response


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

    for field in ('account_type', 'billing_cycle'):
        if field in changes and changes[field] is None:
            errors.append({'field': field, 'message': 'Must not be null'})
    if 'organization_name' in changes:
        changes['organization_name'] = (changes['organization_name'] or '').strip() or None
    if changes.get('account_type', current_user.account_type) == 'business' and not changes.get('organization_name', current_user.organization_name):
        errors.append({'field': 'organizationName', 'message': 'Business accounts require an organization name'})

    if errors:
        raise AppError(422, ErrorCode.VALIDATION_ERROR, "Request validation failed", errors)

    for name, value in changes.items():
        setattr(current_user, name, value)
    db.commit()
    db.refresh(current_user)
    return success(build_me_payload(current_user))


@router.get("/me/data-summary")
def get_data_summary(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = data_summary(db, current_user.id)
    return success(DataSummaryOut(
        uploaded=s["uploaded"], qa_accepted=s["qaAccepted"],
        training_eligible=s["trainingEligible"], commercial_use_eligible=s["commercialUseEligible"],
    ))

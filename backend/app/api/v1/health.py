from fastapi import APIRouter, Depends, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.envelope import success
from app.db.database import get_db
from app.services import storage_service

router = APIRouter(tags=["system"])

FEATURE_ROUTES: dict[str, tuple[str, str]] = {
    "auth": ("POST", "/auth/login"),
    "profile": ("GET", "/me"),
    "dictionary": ("GET", "/signs"),
    "textToSign": ("POST", "/text-to-sign/sequence"),
    "recognitionFeedback": ("POST", "/recognition/feedback"),
    "contributions": ("POST", "/contributions"),
    "rewards": ("POST", "/rewards/redeem"),
    "learning": ("GET", "/learning/deck"),
    "reviews": ("GET", "/reviews/queue"),
    "motionWorkflow": ("GET", "/admin/motion-jobs"),
    "translationReview": ("GET", "/review/translation-proposals"),
    "policies": ("GET", "/policies/contribution"),
    "organizations": ("GET", "/organizations/me"),
}

def build_feature_flags(request: Request) -> dict[str, bool]:
    paths = request.app.openapi().get("paths", {})
    prefix = settings.API_V1_PREFIX
    return {
        name: method.lower() in paths.get(f"{prefix}{target_path}", {})
        for name, (method, target_path) in FEATURE_ROUTES.items()
    }

@router.get("/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        db_status = "up"
    except Exception:
        db_status = "down"
    return success(
        {
            "status": "ok" if db_status == "up" else "degraded",
            "env": settings.ENV,
            "version": settings.APP_VERSION,
            "dependencies": {"database": db_status},
        }
    )

@router.get("/config")
def config(request: Request):
    return success(
        {
            "appVersion": settings.APP_VERSION,
            "apiVersion": "v1",
            "skeletonVersion": settings.SKELETON_VERSION,
            "mapperVersion": settings.MAPPER_VERSION,
            "supportedRegions": settings.supported_regions,
            "features": build_feature_flags(request),
            "policyVersion": settings.POLICY_VERSION,
            "avatar": _avatar(),
        }
    )



def _avatar() -> dict | None:
    if not settings.AVATAR_GLB_KEY:
        return None
    return {
        "version": settings.AVATAR_VERSION or None,
        "url": storage_service.asset_url(settings.AVATAR_GLB_KEY),
    }
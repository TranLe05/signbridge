from fastapi import APIRouter, Depends, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.envelope import success
from app.db.database import get_db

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
}


def _registered_routes(request: Request) -> set[tuple[str, str]]:
    """Tap hop (METHOD, path) cua moi route dang chay trong app."""
    found: set[tuple[str, str]] = set()
    for route in request.app.routes:
        path = getattr(route, "path", None)
        methods = getattr(route, "methods", None) or set()
        if path:
            for method in methods:
                found.add((method, path))
    return found


def build_feature_flags(request: Request) -> dict[str, bool]:
    registered = _registered_routes(request)
    prefix = settings.API_V1_PREFIX
    return {
        name: (method, f"{prefix}{path}") in registered
        for name, (method, path) in FEATURE_ROUTES.items()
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
        }
    )

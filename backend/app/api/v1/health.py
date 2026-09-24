from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.envelope import success
from app.db.database import get_db

router = APIRouter(tags=["system"])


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
def config():
    return success(
        {
            "appVersion": settings.APP_VERSION,
            "apiVersion": "v1",
            "skeletonVersion": settings.SKELETON_VERSION,
            "mapperVersion": settings.MAPPER_VERSION,
            "supportedRegions": settings.supported_regions,
            "features": {
                "auth": True,
                "dictionary": True,
                "textToSign": True,
                "recognitionFeedback": True,
                "recognitionLogging": False,
                "conversation": False,
                "flashcard": False,
            },
        }
    )

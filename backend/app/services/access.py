from typing import NoReturn

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError, ErrorCode
from app.services import usage


def is_free_category(slug: str | None) -> bool:
    return slug in settings.free_learning_categories


def can_access_learning(slug: str | None, is_pro: bool) -> bool:
    return is_pro or is_free_category(slug)


def raise_paywall(db: Session, feature: str) -> NoReturn:
    """Ghi nhận lượt chạm paywall rồi trả 403 PRO_REQUIRED."""
    usage.add(db, usage.PAYWALL_HITS, 1)
    db.commit()          # phải commit trước khi raise, nếu không get_db đóng session và mất số đếm
    raise AppError(403, ErrorCode.PRO_REQUIRED,
                   "This content requires a Pro plan. Please upgrade.",
                   {"feature": feature})


def feature_summary(is_pro: bool) -> dict:
    """App dùng để biết nên hiện khóa ở đâu."""
    return {
        "dictionary": True,
        "textToSign": True,
        "translations": True,
        "recognition": True,
        "contributions": True,
        "learning": {
            "level": "full" if is_pro else "basic",
            "freeCategories": settings.free_learning_categories,
        },
    }
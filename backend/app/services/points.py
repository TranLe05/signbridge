from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.flywheel import PointLedger


def get_balance(db: Session, user_id) -> int:
    return int(db.scalar(
        select(func.coalesce(func.sum(PointLedger.delta), 0))
        .where(PointLedger.user_id == user_id)
    ) or 0)
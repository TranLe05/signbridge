from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.envelope import success
from app.core.errors import AppError, NotFoundError
from app.core.security import as_utc, now_utc
from app.db.database import get_db
from app.models.flywheel import PointLedger, RewardRedemption
from app.models.user import User

router = APIRouter(prefix="/rewards", tags=["rewards"])


def _balance(db: Session, user_id) -> int:
    return db.scalar(
        select(func.coalesce(func.sum(PointLedger.delta), 0)).where(PointLedger.user_id == user_id)
    ) or 0


@router.get("/balance")
def get_balance(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """FE dùng endpoint này thay cho số điểm hard-code."""
    history = db.scalars(
        select(PointLedger)
        .where(PointLedger.user_id == current_user.id)
        .order_by(PointLedger.created_at.desc())
        .limit(20)
    ).all()
    return success({
        "points": _balance(db, current_user.id),
        "redeemCost": settings.REDEEM_COST,
        "rewardProDays": settings.REWARD_PRO_DAYS,
        "rewardProUntil": current_user.reward_pro_until,
        "history": [
            {"id": str(h.id), "delta": h.delta, "reason": h.reason, "createdAt": h.created_at}
            for h in history
        ],
    })


@router.post("/redeem")
def redeem_reward(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    # Khóa dòng user: 2 request song song không đổi được 2 lần với cùng số điểm.
    user = db.scalar(select(User).where(User.id == current_user.id).with_for_update())
    if user is None:
        raise NotFoundError("User not found")

    total_points = _balance(db, user.id)
    cost = settings.REDEEM_COST
    if total_points < cost:
        raise AppError(
            400, "INSUFFICIENT_POINTS",
            f"Not enough points to redeem. You have {total_points}, need {cost}.",
            {"points": total_points, "required": cost},
        )

    ledger = PointLedger(user_id=user.id, delta=-cost, reason="redeem_reward_pro")
    db.add(ledger)
    db.flush()  # lấy ledger.id

    now = now_utc()
    current_until = as_utc(user.reward_pro_until) if user.reward_pro_until else None
    starts_at = current_until if current_until and current_until > now else now  # cộng dồn nếu còn hạn
    ends_at = starts_at + timedelta(days=settings.REWARD_PRO_DAYS)

    user.reward_pro_until = ends_at
    db.add(RewardRedemption(
        user_id=user.id, ledger_id=ledger.id, points_spent=cost,
        grant_days=settings.REWARD_PRO_DAYS, starts_at=starts_at, ends_at=ends_at,
    ))
    db.commit()

    return success({
        "message": "Reward redeemed successfully",
        "rewardProUntil": ends_at,
        "remainingPoints": total_points - cost,
    })
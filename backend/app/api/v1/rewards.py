from datetime import timedelta

from fastapi import APIRouter, Depends, Header
from app.core.idempotency import clean_key
from app.schemas.reward import RedeemReq
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.envelope import success
from app.core.errors import AppError, NotFoundError, ErrorCode
from app.core.rate_limit import limit_redeem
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


@router.post("/redeem", dependencies=[Depends(limit_redeem)])
def redeem_reward(
    body: RedeemReq | None = None,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    key = clean_key((body.client_request_id if body else None) or idempotency_key)

    user = db.scalar(select(User).where(User.id == current_user.id).with_for_update())
    if user is None:
        raise NotFoundError("User not found")

    if key:
        prev = db.scalar(select(RewardRedemption).where(
            RewardRedemption.user_id == user.id, RewardRedemption.client_request_id == key
        ))
        if prev is not None:
            resp = success({
                "message": "Reward redeemed successfully",
                "rewardProUntil": as_utc(prev.ends_at),
                "remainingPoints": prev.balance_after,
                "replayed": True,
            })
            resp.headers["Idempotent-Replayed"] = "true"
            return resp

    total_points = _balance(db, user.id)
    cost = settings.REDEEM_COST
    if total_points < cost:
        raise AppError(
            400, ErrorCode.INSUFFICIENT_POINTS,
            f"Not enough points to redeem. You have {total_points}, need {cost}.",
            {"points": total_points, "required": cost},
        )

    ledger = PointLedger(user_id=user.id, delta=-cost, reason="redeem_reward_pro")
    db.add(ledger)
    db.flush()

    now = now_utc()
    current_until = as_utc(user.reward_pro_until) if user.reward_pro_until else None
    starts_at = current_until if current_until and current_until > now else now
    ends_at = starts_at + timedelta(days=settings.REWARD_PRO_DAYS)

    user.reward_pro_until = ends_at
    db.add(RewardRedemption(
        user_id=user.id, ledger_id=ledger.id, points_spent=cost,
        grant_days=settings.REWARD_PRO_DAYS, starts_at=starts_at, ends_at=ends_at,
        client_request_id=key, balance_after=total_points - cost,
    ))
    db.commit()

    return success({
        "message": "Reward redeemed successfully",
        "rewardProUntil": ends_at,
        "remainingPoints": total_points - cost,
        "replayed": False,
    })
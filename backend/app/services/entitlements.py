from datetime import datetime, timedelta, timezone


def _utc(v: datetime | None) -> datetime | None:
    if v is None:
        return None
    return (v if v.tzinfo else v.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)


def grant_window(current: datetime | None, days: int, *, now: datetime | None = None) -> tuple[datetime, datetime]:
    """(starts_at, ends_at). Con han thi cong don."""
    if days <= 0:
        raise ValueError("days must be positive")
    n = _utc(now) if now else datetime.now(timezone.utc)
    cur = _utc(current)
    start = cur if cur and cur > n else n
    return start, start + timedelta(days=days)


def extend_until(current: datetime | None, days: int, *, now: datetime | None = None) -> datetime:
    return grant_window(current, days, now=now)[1]


def _state(exp: datetime | None, now: datetime) -> str:
    return "inactive" if exp is None else ("active" if exp > now else "expired")


def pro_status(
    paid_until: datetime | None,
    reward_until: datetime | None,
    *,
    org_until: datetime | None = None,
    now: datetime | None = None,
) -> dict:
    n = _utc(now) if now else datetime.now(timezone.utc)
    paid, reward, org = _utc(paid_until), _utc(reward_until), _utc(org_until)
    ps, rs, os_ = _state(paid, n), _state(reward, n), _state(org, n)
    active = [e for e, s in ((paid, ps), (org, os_), (reward, rs)) if s == "active"]
    return {
        "isPro": bool(active),
        # uu tien: tra tien > to chuc > thuong diem
        "source": (
            "paid"
            if ps == "active"
            else "organization"
            if os_ == "active"
            else "reward"
            if rs == "active"
            else None
        ),
        "proUntil": max(active) if active else None,
        "paid": {"status": ps, "expiresAt": paid},
        "organization": {"status": os_, "expiresAt": org},
        "reward": {"status": rs, "expiresAt": reward},
    }


def build_entitlement_summary(
    reward_pro_until: datetime | None,
    contribution_points: int,
    *,
    paid_pro_until: datetime | None = None,
    org_pro_until: datetime | None = None,
    now: datetime | None = None,
) -> dict:
    if isinstance(contribution_points, bool) or not isinstance(contribution_points, int) or contribution_points < 0:
        raise ValueError("Contribution balance must be a non-negative integer")

    s = pro_status(paid_pro_until, reward_pro_until, org_until=org_pro_until, now=now)

    label = (
        "Pro"
        if s["paid"]["status"] == "active"
        else "Organization Pro"
        if s["organization"]["status"] == "active"
        else "Reward Pro"
        if s["isPro"]
        else "Free"
    )

    return {
        "accessLevel": "pro" if s["isPro"] else "free",
        "planLabel": label,
        "paidPro": s["paid"],
        "paidProSupported": True,
        "rewardPro": s["reward"],
        "organizationPro": s["organization"],
        "contributionPoints": contribution_points,
    }
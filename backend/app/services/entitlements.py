from datetime import datetime, timedelta, timezone


def _utc(v):
    if v is None:
        return None
    return (v if v.tzinfo else v.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)


def grant_window(current, days, *, now=None):
    """(starts_at, ends_at). Còn hạn thì cộng dồn."""
    if days <= 0:
        raise ValueError("days must be positive")
    n = _utc(now) if now else datetime.now(timezone.utc)
    cur = _utc(current)
    start = cur if cur and cur > n else n
    return start, start + timedelta(days=days)


def extend_until(current, days, *, now=None):
    return grant_window(current, days, now=now)[1]


def _state(exp, now):
    return "inactive" if exp is None else ("active" if exp > now else "expired")


def pro_status(paid_until, reward_until, *, now=None):
    n = _utc(now) if now else datetime.now(timezone.utc)
    paid, reward = _utc(paid_until), _utc(reward_until)
    ps, rs = _state(paid, n), _state(reward, n)
    active = [e for e, s in ((paid, ps), (reward, rs)) if s == "active"]
    return {
        "isPro": bool(active),
        "source": "paid" if ps == "active" else "reward" if rs == "active" else None,
        "proUntil": max(active) if active else None,
        "paid": {"status": ps, "expiresAt": paid},
        "reward": {"status": rs, "expiresAt": reward},
    }


def build_entitlement_summary(reward_pro_until, contribution_points, *, paid_pro_until=None, now=None):
    if isinstance(contribution_points, bool) or not isinstance(contribution_points, int) or contribution_points < 0:
        raise ValueError("Contribution balance must be a non-negative integer")
    s = pro_status(paid_pro_until, reward_pro_until, now=now)
    label = "Pro" if s["paid"]["status"] == "active" else "Reward Pro" if s["isPro"] else "Free"
    return {
        "accessLevel": "pro" if s["isPro"] else "free",
        "planLabel": label,
        "paidPro": s["paid"],
        "paidProSupported": True,
        "rewardPro": s["reward"],
        "contributionPoints": contribution_points,
    }
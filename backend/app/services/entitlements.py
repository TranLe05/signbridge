"""Read-only account plan summary from the existing reward entitlement.

Paid subscriptions are not present in the current database schema.
No paid entitlement is invented or inferred from contribution points.
"""
from datetime import datetime, timezone


def build_entitlement_summary(
    reward_pro_until: datetime | None,
    contribution_points: int,
    *,
    now: datetime | None = None,
) -> dict:
    if isinstance(contribution_points, bool) or not isinstance(contribution_points, int) or contribution_points < 0:
        raise ValueError("Contribution balance must be a non-negative integer")
    current = now or datetime.now(timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    current = current.astimezone(timezone.utc)
    expiry = reward_pro_until
    if expiry is not None:
        if expiry.tzinfo is None:
            expiry = expiry.replace(tzinfo=timezone.utc)
        expiry = expiry.astimezone(timezone.utc)
    status = "inactive" if expiry is None else ("active" if expiry > current else "expired")
    return {
        "accessLevel": "pro" if status == "active" else "free",
        "planLabel": "Reward Pro" if status == "active" else "Free",
        "paidPro": None,
        "paidProSupported": False,
        "rewardPro": {"status": status, "expiresAt": expiry},
        "contributionPoints": contribution_points,
    }

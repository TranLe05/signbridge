from datetime import datetime, timedelta
import uuid

from sqlalchemy import func, select

from app.core.config import settings
from app.models.catalog import Sign, SignCategory
from app.models.contribution import Contribution
from app.models.flywheel import PointLedger, RewardRedemption
from app.models.user import User
from app.services.entitlements import _utc
from tests.helpers import grant_required_in_db

REGISTER, LOGIN = "/api/v1/auth/register", "/api/v1/auth/login"
PASSWORD = "Signbridge123"


def make_user(client, db, role="user"):
    email = f"{uuid.uuid4().hex[:8]}@example.com"
    client.post(REGISTER, json={"email": email, "password": PASSWORD})
    user = db.scalar(select(User).where(User.email == email))
    if role != "user":
        user.role = role
        db.commit()
    token = client.post(LOGIN, json={"email": email, "password": PASSWORD}).json()["data"]["accessToken"]
    return user, {"Authorization": f"Bearer {token}"}


def make_sign(db):
    cat = SignCategory(slug=f"c-{uuid.uuid4().hex[:6]}", name="c")
    db.add(cat)
    db.commit()
    sign = Sign(key=f"k-{uuid.uuid4().hex[:6]}", word="w", gloss="G", category_id=cat.id)
    db.add(sign)
    db.commit()
    return sign


def make_contrib(db, user, sign, status="uploaded"):
    c = Contribution(user_id=user.id, sign_id=sign.id, status=status)
    db.add(c)
    db.commit()
    if status != "draft":
        grant_required_in_db(db, c)
    return c


def review(client, headers, contrib_id, status="accepted"):
    return client.post(f"/api/v1/contributions/{contrib_id}/reviews", json={"status": status}, headers=headers)


# ---------- review & điểm ----------
def test_qa_accepted_gives_points(client, db):
    _, qa_h = make_user(client, db, "qa")
    user, _ = make_user(client, db)
    c = make_contrib(db, user, make_sign(db))

    r = review(client, qa_h, c.id)
    assert r.status_code == 200 and r.json()["data"]["pointsAwarded"] == settings.POINTS_PER_ACCEPTED

    rows = db.scalars(select(PointLedger).where(PointLedger.user_id == user.id)).all()
    assert len(rows) == 1 and rows[0].delta == settings.POINTS_PER_ACCEPTED and rows[0].reason == "qa_accepted"


def test_review_twice_does_not_double_award(client, db):
    _, qa_h = make_user(client, db, "qa")
    user, _ = make_user(client, db)
    c = make_contrib(db, user, make_sign(db))

    assert review(client, qa_h, c.id).status_code == 200
    assert review(client, qa_h, c.id).status_code == 409
    assert db.scalar(select(func.count(PointLedger.id)).where(PointLedger.user_id == user.id)) == 1


def test_rejected_gives_no_points(client, db):
    _, qa_h = make_user(client, db, "qa")
    user, _ = make_user(client, db)
    c = make_contrib(db, user, make_sign(db))
    assert review(client, qa_h, c.id, "rejected").status_code == 200
    assert db.scalar(select(func.count(PointLedger.id)).where(PointLedger.user_id == user.id)) == 0


def test_qa_cannot_review_own_contribution(client, db):
    qa, qa_h = make_user(client, db, "qa")
    c = make_contrib(db, qa, make_sign(db))
    assert review(client, qa_h, c.id).status_code == 403


def test_normal_user_cannot_review(client, db):
    user, h = make_user(client, db)
    c = make_contrib(db, user, make_sign(db))
    assert review(client, h, c.id).status_code == 403


def test_invalid_review_status_is_422(client, db):
    _, qa_h = make_user(client, db, "qa")
    user, _ = make_user(client, db)
    c = make_contrib(db, user, make_sign(db))
    assert review(client, qa_h, c.id, "pending").status_code == 422


def test_max_accepted_per_pilot_limit(client, db):
    _, qa_h = make_user(client, db, "qa")
    user, _ = make_user(client, db)
    sign = make_sign(db)
    for _ in range(settings.MAX_ACCEPTED_PER_PILOT):
        make_contrib(db, user, sign, status="accepted")
    extra = make_contrib(db, user, sign)

    assert review(client, qa_h, extra.id).status_code == 200
    db.refresh(extra)
    assert extra.status == "accepted"
    assert (db.scalar(select(func.sum(PointLedger.delta)).where(PointLedger.user_id == user.id)) or 0) == 0


# redeem 
def test_redeem_success_writes_ledger_and_redemption(client, db):
    user, h = make_user(client, db)
    db.add(PointLedger(user_id=user.id, delta=settings.REDEEM_COST, reason="manual_bonus"))
    db.commit()

    r = client.post("/api/v1/rewards/redeem", headers=h)
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["remainingPoints"] == 0 and data["rewardProUntil"] is not None

    red = db.scalar(select(RewardRedemption).where(RewardRedemption.user_id == user.id))
    assert red.points_spent == settings.REDEEM_COST and red.grant_days == settings.REWARD_PRO_DAYS


def test_redeem_twice_stacks_days(client, db):
    user, h = make_user(client, db)
    db.add(PointLedger(user_id=user.id, delta=settings.REDEEM_COST * 2, reason="manual_bonus"))
    db.commit()

    first = client.post("/api/v1/rewards/redeem", headers=h).json()["data"]["rewardProUntil"]
    second = client.post("/api/v1/rewards/redeem", headers=h).json()["data"]["rewardProUntil"]
    delta = datetime.fromisoformat(second) - datetime.fromisoformat(first)
    assert delta == timedelta(days=settings.REWARD_PRO_DAYS)


def test_redeem_insufficient_points(client, db):
    user, h = make_user(client, db)
    db.add(PointLedger(user_id=user.id, delta=10, reason="manual_bonus"))
    db.commit()

    r = client.post("/api/v1/rewards/redeem", headers=h)
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "INSUFFICIENT_POINTS"


def test_balance_endpoint_matches_ledger(client, db):
    user, h = make_user(client, db)
    db.add_all([
        PointLedger(user_id=user.id, delta=30, reason="manual_bonus"),
        PointLedger(user_id=user.id, delta=-10, reason="manual_adjust"),
    ])
    db.commit()

    data = client.get("/api/v1/rewards/balance", headers=h).json()["data"]
    assert data["points"] == 20 and len(data["history"]) == 2


def test_pilot_limit_is_not_exceeded_when_many_videos_are_reviewed(
    client, db, monkeypatch, make_user, make_sign, make_contrib
):
    monkeypatch.setattr(settings, "MAX_ACCEPTED_PER_PILOT", 2)
    _, qa_h = make_user("qa")
    user, _ = make_user()
    sign = make_sign()
    cs = [make_contrib(user, sign) for _ in range(4)]
    for c in cs:
        assert review(client, qa_h, c.id).status_code == 200

    rows = db.scalars(select(PointLedger).where(PointLedger.user_id == user.id)).all()
    assert len(rows) == 2 and sum(r.delta for r in rows) == 2 * settings.POINTS_PER_ACCEPTED


def test_redeem_with_same_key_is_applied_once(client, db):
    user, h = make_user(client, db)
    db.add(PointLedger(user_id=user.id, delta=settings.REDEEM_COST * 3, reason="manual_bonus"))
    db.commit()

    body = {"clientRequestId": "redeem-0001-abcd"}
    first = client.post("/api/v1/rewards/redeem", json=body, headers=h)
    second = client.post("/api/v1/rewards/redeem", json=body, headers=h)

    assert first.status_code == second.status_code == 200
    a, b = first.json()["data"], second.json()["data"]
    assert a["replayed"] is False and b["replayed"] is True
    
    d1 = _utc(datetime.fromisoformat(a["rewardProUntil"]))
    d2 = _utc(datetime.fromisoformat(b["rewardProUntil"]))
    assert d1 == d2 and a["remainingPoints"] == b["remainingPoints"]
    
    assert second.headers["Idempotent-Replayed"] == "true"
    assert db.scalar(select(func.count(RewardRedemption.id)).where(RewardRedemption.user_id == user.id)) == 1

    points = client.get("/api/v1/rewards/balance", headers=h).json()["data"]["points"]
    assert points == settings.REDEEM_COST * 2          # chỉ trừ 1 lần


def test_redeem_with_different_keys_redeems_twice(client, db):
    user, h = make_user(client, db)
    db.add(PointLedger(user_id=user.id, delta=settings.REDEEM_COST * 2, reason="manual_bonus"))
    db.commit()
    for key in ("redeem-0001-aaaa", "redeem-0002-bbbb"):
        assert client.post("/api/v1/rewards/redeem", json={"clientRequestId": key}, headers=h).status_code == 200
    assert client.get("/api/v1/rewards/balance", headers=h).json()["data"]["points"] == 0


def test_redeem_key_in_header_is_supported(client, db):
    user, h = make_user(client, db)
    db.add(PointLedger(user_id=user.id, delta=settings.REDEEM_COST * 2, reason="manual_bonus"))
    db.commit()
    hdr = {**h, "Idempotency-Key": "redeem-0003-cccc"}
    assert client.post("/api/v1/rewards/redeem", headers=hdr).json()["data"]["replayed"] is False
    assert client.post("/api/v1/rewards/redeem", headers=hdr).json()["data"]["replayed"] is True


def test_replayed_redeem_still_works_after_points_run_out(client, db):
    user, h = make_user(client, db)
    db.add(PointLedger(user_id=user.id, delta=settings.REDEEM_COST, reason="manual_bonus"))
    db.commit()
    body = {"clientRequestId": "redeem-0004-dddd"}
    assert client.post("/api/v1/rewards/redeem", json=body, headers=h).status_code == 200
    again = client.post("/api/v1/rewards/redeem", json=body, headers=h)
    assert again.status_code == 200 and again.json()["data"]["replayed"] is True


def test_redeem_is_rate_limited(client, db):
    user, h = make_user(client, db)
    codes = {client.post("/api/v1/rewards/redeem", headers=h).status_code for _ in range(12)}
    assert 429 in codes


def test_redeem_without_body_still_works(client, db):
    user, h = make_user(client, db)
    db.add(PointLedger(user_id=user.id, delta=settings.REDEEM_COST, reason="manual_bonus"))
    db.commit()
    r = client.post("/api/v1/rewards/redeem", headers=h)   # không body, không key
    assert r.status_code == 200 and r.json()["data"]["replayed"] is False
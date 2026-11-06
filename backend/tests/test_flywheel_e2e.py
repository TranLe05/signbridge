from app.core.config import settings
from tests.helpers import grant_required

BASE = "/api/v1/contributions"


def _upload(client, h, sign_id) -> str:
    c = client.post(BASE, json={"signId": str(sign_id)}, headers=h).json()["data"]
    grant_required(client, h, c["id"])
    assert client.post(f"{BASE}/{c['id']}/media/presign", headers=h).status_code == 200
    done = client.post(f"{BASE}/{c['id']}/media/complete", headers=h)
    assert done.status_code == 200 and done.json()["data"]["lifecycleStatus"] == "uploaded"
    return c["id"]


def test_flywheel_end_to_end(client, monkeypatch, make_user, make_sign):
    monkeypatch.setattr("app.services.storage_service.presign_put", lambda k, ct, ttl: "https://s3.test/x")
    monkeypatch.setattr("app.services.storage_service.head_object",
                        lambda k: {"ContentLength": 50, "ETag": '"e"'})
    monkeypatch.setattr(settings, "COMMERCIAL_ELIGIBILITY_ENABLED", True)
    monkeypatch.setattr(settings, "POINTS_PER_ACCEPTED", 10)
    monkeypatch.setattr(settings, "REDEEM_COST", 20)

    _, user_h = make_user()
    _, qa_h = make_user("qa")
    sign = make_sign()

    # User upload 2 video
    c1 = _upload(client, user_h, sign.id)
    c2 = _upload(client, user_h, sign.id)

    # Consent cho video 1
    r = client.post(f"{BASE}/{c1}/consents", headers=user_h, json={"consents": [
        {"purpose": "training", "granted": True}, {"purpose": "commercial", "granted": True}]})
    assert r.status_code == 200

    # History: đang chờ duyệt
    items = client.get(BASE, headers=user_h).json()["data"]["items"]
    assert {i["status"] for i in items} == {"pending"}

    # QA thấy trong queue và duyệt cả hai
    queue = {q["id"] for q in client.get("/api/v1/reviews/queue", headers=qa_h).json()["data"]}
    assert {c1, c2} <= queue
    for cid in (c1, c2):
        r = client.post(f"{BASE}/{cid}/reviews", json={"status": "accepted"}, headers=qa_h)
        assert r.status_code == 200 and r.json()["data"]["pointsAwarded"] == 10

    # Dashboard: 4 con số tách biệt
    summary = client.get("/api/v1/me/data-summary", headers=user_h).json()["data"]
    assert summary == {"uploaded": 2, "qaAccepted": 2, "trainingEligible": 1, "commercialUseEligible": 1}

    # Điểm lấy từ ledger, không hard-code
    bal = client.get("/api/v1/rewards/balance", headers=user_h).json()["data"]
    assert bal["points"] == 20 and bal["rewardProUntil"] is None

    # Đổi thưởng
    red = client.post("/api/v1/rewards/redeem", headers=user_h)
    assert red.status_code == 200 and red.json()["data"]["remainingPoints"] == 0
    bal = client.get("/api/v1/rewards/balance", headers=user_h).json()["data"]
    assert bal["points"] == 0 and bal["rewardProUntil"] is not None

    # Hết điểm thì không đổi được nữa
    again = client.post("/api/v1/rewards/redeem", headers=user_h)
    assert again.status_code == 400 and again.json()["error"]["code"] == "INSUFFICIENT_POINTS"
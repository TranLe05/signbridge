from app.core.config import settings
from tests.helpers import grant_required

BASE = "/api/v1/contributions"


def _patch_storage(monkeypatch):
    monkeypatch.setattr("app.services.storage_service.presign_put", lambda k, ct, ttl: "https://s3.test/x")
    monkeypatch.setattr("app.services.storage_service.head_object",
                        lambda k: {"ContentLength": 50, "ETag": '"e"'})


def _draft(client, h, sign):
    return client.post(BASE, json={"signId": str(sign.id)}, headers=h).json()["data"]


def test_presign_requires_consent(client, make_user, make_sign, monkeypatch):
    _patch_storage(monkeypatch)
    _, h = make_user()
    c = _draft(client, h, make_sign())
    r = client.post(f"{BASE}/{c['id']}/media/presign", headers=h)
    err = r.json()["error"]
    assert r.status_code == 409 and err["code"] == "CONSENT_REQUIRED"
    assert set(err["details"]["missing"]) == {"storage", "qa_review"}


def test_optional_consent_alone_does_not_unlock_upload(client, make_user, make_sign, monkeypatch):
    _patch_storage(monkeypatch)
    _, h = make_user()
    c = _draft(client, h, make_sign())
    client.post(f"{BASE}/{c['id']}/consents", headers=h,
                json={"consents": [{"purpose": "training", "granted": True}],
                      "policyVersion": settings.POLICY_VERSION})
    assert client.post(f"{BASE}/{c['id']}/media/presign", headers=h).status_code == 409


def test_presign_allowed_after_required_consents(client, make_user, make_sign, monkeypatch):
    _patch_storage(monkeypatch)
    _, h = make_user()
    c = _draft(client, h, make_sign())
    grant_required(client, h, c["id"])
    assert client.post(f"{BASE}/{c['id']}/media/presign", headers=h).status_code == 200


def test_accept_after_withdrawal_is_blocked_and_gives_no_points(client, make_user, make_sign, monkeypatch):
    _patch_storage(monkeypatch)
    _, h = make_user()
    _, qa_h = make_user("qa")
    c = _draft(client, h, make_sign())
    grant_required(client, h, c["id"])
    assert client.post(f"{BASE}/{c['id']}/media/presign", headers=h).status_code == 200
    assert client.post(f"{BASE}/{c['id']}/media/complete", headers=h).status_code == 200

    client.post(f"{BASE}/{c['id']}/consents", headers=h,
                json={"consents": [{"purpose": "qa_review", "granted": False}],
                      "policyVersion": settings.POLICY_VERSION})
    r = client.post(f"{BASE}/{c['id']}/reviews", json={"status": "accepted"}, headers=qa_h)
    assert r.status_code == 409 and r.json()["error"]["code"] == "CONSENT_REQUIRED"
    assert client.get("/api/v1/rewards/balance", headers=h).json()["data"]["points"] == 0


def test_policy_notice_is_public(client):
    d = client.get("/api/v1/policies/contribution").json()["data"]
    assert d["policyVersion"] == settings.POLICY_VERSION
    assert {p["purpose"] for p in d["purposes"] if p["required"]} == {"storage", "qa_review"}
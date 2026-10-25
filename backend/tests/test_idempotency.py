import uuid

from sqlalchemy import func, select

from app.models.contribution import Contribution

BASE = "/api/v1/contributions"
KEY = "req-0001-abcd"


def _create(client, h, sign, **extra):
    return client.post(BASE, json={"signId": str(sign.id), **extra}, headers=h)


def test_same_client_request_id_returns_same_contribution(client, db, make_user, make_sign):
    user, h = make_user()
    sign = make_sign()
    first = _create(client, h, sign, clientRequestId=KEY)
    second = _create(client, h, sign, clientRequestId=KEY)
    assert first.status_code == 201 and second.status_code == 200
    assert first.json()["data"]["id"] == second.json()["data"]["id"]
    assert second.headers["Idempotent-Replayed"] == "true"
    assert db.scalar(select(func.count(Contribution.id)).where(Contribution.user_id == user.id)) == 1


def test_idempotency_key_in_header_is_supported(client, make_user, make_sign):
    _, h = make_user()
    sign = make_sign()
    a = client.post(BASE, json={"signId": str(sign.id)}, headers={**h, "Idempotency-Key": KEY})
    b = client.post(BASE, json={"signId": str(sign.id)}, headers={**h, "Idempotency-Key": KEY})
    assert a.json()["data"]["id"] == b.json()["data"]["id"]


def test_different_keys_create_different_contributions(client, make_user, make_sign):
    _, h = make_user()
    sign = make_sign()
    a = _create(client, h, sign, clientRequestId="req-0001-aaaa").json()["data"]["id"]
    b = _create(client, h, sign, clientRequestId="req-0002-bbbb").json()["data"]["id"]
    assert a != b


def test_without_key_each_call_creates_new_contribution(client, make_user, make_sign):
    _, h = make_user()
    sign = make_sign()
    assert _create(client, h, sign).json()["data"]["id"] != _create(client, h, sign).json()["data"]["id"]


def test_same_key_with_different_sign_is_conflict(client, make_user, make_sign):
    _, h = make_user()
    assert _create(client, h, make_sign(), clientRequestId=KEY).status_code == 201
    r = _create(client, h, make_sign(), clientRequestId=KEY)
    assert r.status_code == 409 and r.json()["error"]["code"] == "IDEMPOTENCY_KEY_REUSED"


def test_same_key_from_two_users_is_independent(client, make_user, make_sign):
    _, h1 = make_user()
    _, h2 = make_user()
    sign = make_sign()
    a, b = _create(client, h1, sign, clientRequestId=KEY), _create(client, h2, sign, clientRequestId=KEY)
    assert a.status_code == b.status_code == 201
    assert a.json()["data"]["id"] != b.json()["data"]["id"]


def test_create_race_is_resolved_to_replay(client, make_user, make_sign, monkeypatch):
    """Request thứ hai không thấy bản của request đầu lúc kiểm tra -> unique constraint xử lý."""
    from app.api.v1 import contributions as mod
    _, h = make_user()
    sign = make_sign()
    first = _create(client, h, sign, clientRequestId=KEY).json()["data"]

    real, calls = mod._find_by_key, {"n": 0}

    def fake(db_, user_id, key):
        calls["n"] += 1
        return None if calls["n"] == 1 else real(db_, user_id, key)

    monkeypatch.setattr(mod, "_find_by_key", fake)
    r = _create(client, h, sign, clientRequestId=KEY)
    assert r.status_code == 200 and r.json()["data"]["id"] == first["id"]


def test_invalid_client_request_id_is_422(client, make_user, make_sign):
    _, h = make_user()
    assert _create(client, h, make_sign(), clientRequestId="short").status_code == 422
    assert _create(client, h, make_sign(), clientRequestId="has space in it").status_code == 422


def test_region_is_stored_and_validated(client, make_user, make_sign):
    _, h = make_user()
    ok = _create(client, h, make_sign(), region="south")
    assert ok.status_code == 201 and ok.json()["data"]["region"] == "south"
    assert _create(client, h, make_sign(), region="mars").status_code == 422


def test_consent_rejects_stale_policy_version(client, make_user, make_sign, make_contrib):
    version = client.get("/api/v1/config").json()["data"]["policyVersion"]
    u, h = make_user()
    c = make_contrib(u, make_sign(), "uploaded")
    body = {"consents": [{"purpose": "training", "granted": True}]}
    ok = client.post(f"{BASE}/{c.id}/consents", json={**body, "policyVersion": version}, headers=h)
    assert ok.status_code == 200
    stale = client.post(f"{BASE}/{c.id}/consents", json={**body, "policyVersion": "old"}, headers=h)
    assert stale.status_code == 409 and stale.json()["error"]["code"] == "POLICY_VERSION_MISMATCH"


def test_presign_is_rate_limited(client, monkeypatch, make_user, make_sign):
    monkeypatch.setattr("app.services.storage_service.presign_put", lambda k, ct, ttl: "https://s3.test/x")
    _, h = make_user()
    c = _create(client, h, make_sign()).json()["data"]
    codes = {client.post(f"{BASE}/{c['id']}/media/presign", headers=h).status_code for _ in range(22)}
    assert 429 in codes
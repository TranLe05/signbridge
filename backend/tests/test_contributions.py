import uuid

from sqlalchemy import select

from app.core.config import settings
from app.models.contribution import ConsentRecord, ContributionMedia

BASE = "/api/v1/contributions"


# ------------------------------------------------------------------ storage giả
class FakeStorage:
    def __init__(self):
        self.obj: dict | None = None

    def presign_put(self, key, content_type, ttl):
        return f"https://s3.test/{key}?sig=x"

    def head_object(self, key):
        return self.obj


import pytest


@pytest.fixture
def storage(monkeypatch):
    fake = FakeStorage()
    monkeypatch.setattr("app.services.storage_service.presign_put", fake.presign_put)
    monkeypatch.setattr("app.services.storage_service.head_object", fake.head_object)
    return fake


def _new_draft(client, headers, sign):
    r = client.post(BASE, json={"signId": str(sign.id)}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["data"]


# create
def test_create_requires_token(client):
    assert client.post(BASE, json={"signId": str(uuid.uuid4())}).status_code == 401


def test_create_starts_as_draft_and_shows_pending_to_fe(client, make_user, make_sign):
    _, h = make_user()
    d = _new_draft(client, h, make_sign())
    assert d["status"] == "pending"          # FE chỉ biết pending/accepted/rejected
    assert d["lifecycleStatus"] == "draft"   # trạng thái thật trong DB
    assert d["hasMedia"] is False


def test_create_unknown_sign_is_404(client, make_user):
    _, h = make_user()
    assert client.post(BASE, json={"signId": str(uuid.uuid4())}, headers=h).status_code == 404


def test_create_invalid_uuid_is_422_not_500(client, make_user):
    _, h = make_user()
    assert client.post(BASE, json={"signId": "not-a-uuid"}, headers=h).status_code == 422


# history
def test_history_only_returns_own_contributions(client, make_user, make_sign, make_contrib):
    a, ha = make_user()
    b, _ = make_user()
    sign = make_sign()
    make_contrib(a, sign)
    make_contrib(b, sign)

    body = client.get(BASE, headers=ha).json()
    assert body["meta"]["totalItems"] == 1
    assert len(body["data"]["items"]) == 1


def test_history_maps_lifecycle_to_fe_status(client, make_user, make_sign, make_contrib):
    u, h = make_user()
    sign = make_sign()
    for st in ("draft", "uploaded", "in_review", "accepted", "rejected"):
        make_contrib(u, sign, st)

    items = client.get(BASE, headers=h).json()["data"]["items"]
    by_life = {i["lifecycleStatus"]: i["status"] for i in items}
    assert by_life == {
        "draft": "pending", "uploaded": "pending", "in_review": "pending",
        "accepted": "accepted", "rejected": "rejected",
    }


def test_history_is_paginated(client, make_user, make_sign, make_contrib):
    u, h = make_user()
    sign = make_sign()
    for _ in range(3):
        make_contrib(u, sign)

    body = client.get(f"{BASE}?page=1&pageSize=2", headers=h).json()
    assert len(body["data"]["items"]) == 2
    assert body["meta"]["totalItems"] == 3 and body["meta"]["totalPages"] == 2


# upload
def test_upload_flow_marks_uploaded(client, db, storage, make_user, make_sign):
    _, h = make_user()
    c = _new_draft(client, h, make_sign())

    p = client.post(f"{BASE}/{c['id']}/media/presign",
                    json={"contentType": "video/mp4", "sizeBytes": 1234}, headers=h)
    assert p.status_code == 200
    pd = p.json()["data"]
    assert pd["uploadUrl"].startswith("https://s3.test/")
    assert pd["objectKey"].startswith(f"raw/{c['id']}/") and pd["objectKey"].endswith(".mp4")

    storage.obj = {"ContentLength": 1234, "ETag": '"abc"'}
    done = client.post(f"{BASE}/{c['id']}/media/complete",
                       json={"mediaId": pd["mediaId"], "sha256": "a" * 64}, headers=h)
    assert done.status_code == 200
    assert done.json()["data"]["status"] == "pending"
    assert done.json()["data"]["lifecycleStatus"] == "uploaded"
    assert done.json()["data"]["hasMedia"] is True

    db.expire_all()
    media = db.scalar(select(ContributionMedia).where(ContributionMedia.id == uuid.UUID(pd["mediaId"])))
    assert media.upload_completed_at is not None
    assert media.size_bytes == 1234 and media.etag == "abc" and media.sha256 == "a" * 64


def test_presign_and_complete_work_without_body_like_old_fe(client, storage, make_user, make_sign):
    _, h = make_user()
    c = _new_draft(client, h, make_sign())

    p = client.post(f"{BASE}/{c['id']}/media/presign", headers=h)
    assert p.status_code == 200 and p.json()["data"]["uploadUrl"]

    storage.obj = {"ContentLength": 99, "ETag": '"e"'}
    done = client.post(f"{BASE}/{c['id']}/media/complete", headers=h)
    assert done.status_code == 200 and done.json()["data"]["lifecycleStatus"] == "uploaded"


def test_complete_is_idempotent(client, storage, make_user, make_sign):
    _, h = make_user()
    c = _new_draft(client, h, make_sign())
    client.post(f"{BASE}/{c['id']}/media/presign", headers=h)
    storage.obj = {"ContentLength": 10, "ETag": '"e"'}

    first = client.post(f"{BASE}/{c['id']}/media/complete", headers=h)
    second = client.post(f"{BASE}/{c['id']}/media/complete", headers=h)
    assert first.status_code == second.status_code == 200
    assert second.json()["data"]["lifecycleStatus"] == "uploaded"


def test_complete_fails_if_file_never_reached_storage(client, storage, make_user, make_sign):
    _, h = make_user()
    c = _new_draft(client, h, make_sign())
    client.post(f"{BASE}/{c['id']}/media/presign", headers=h)
    storage.obj = None  # FE gọi complete mà chưa PUT file

    r = client.post(f"{BASE}/{c['id']}/media/complete", headers=h)
    assert r.status_code == 400 and r.json()["error"]["code"] == "UPLOAD_NOT_FOUND"


def test_complete_fails_on_size_mismatch(client, storage, make_user, make_sign):
    _, h = make_user()
    c = _new_draft(client, h, make_sign())
    client.post(f"{BASE}/{c['id']}/media/presign",
                json={"contentType": "video/mp4", "sizeBytes": 100}, headers=h)
    storage.obj = {"ContentLength": 200, "ETag": '"e"'}

    r = client.post(f"{BASE}/{c['id']}/media/complete", headers=h)
    assert r.status_code == 400 and r.json()["error"]["code"] == "UPLOAD_SIZE_MISMATCH"


def test_complete_without_presign_is_404(client, make_user, make_sign):
    _, h = make_user()
    c = _new_draft(client, h, make_sign())
    assert client.post(f"{BASE}/{c['id']}/media/complete", headers=h).status_code == 404


def test_presign_rejects_bad_content_type(client, make_user, make_sign):
    _, h = make_user()
    c = _new_draft(client, h, make_sign())
    r = client.post(f"{BASE}/{c['id']}/media/presign",
                    json={"contentType": "text/html", "sizeBytes": 10}, headers=h)
    assert r.status_code == 422 and r.json()["error"]["details"][0]["field"] == "contentType"


def test_presign_rejects_oversized_file(client, monkeypatch, make_user, make_sign):
    monkeypatch.setattr(settings, "MAX_UPLOAD_BYTES", 1000)
    _, h = make_user()
    c = _new_draft(client, h, make_sign())
    r = client.post(f"{BASE}/{c['id']}/media/presign",
                    json={"contentType": "video/mp4", "sizeBytes": 5000}, headers=h)
    assert r.status_code == 422


def test_presign_not_allowed_after_upload(client, make_user, make_sign, make_contrib):
    u, h = make_user()
    c = make_contrib(u, make_sign(), "uploaded")
    r = client.post(f"{BASE}/{c.id}/media/presign", headers=h)
    assert r.status_code == 409 and r.json()["error"]["code"] == "INVALID_STATE"


def test_cannot_upload_to_someone_elses_contribution(client, make_user, make_sign, make_contrib):
    owner, _ = make_user()
    _, other = make_user()
    c = make_contrib(owner, make_sign(), "draft")
    assert client.post(f"{BASE}/{c.id}/media/presign", headers=other).status_code == 404
    assert client.post(f"{BASE}/{c.id}/media/complete", headers=other).status_code == 404


# ------------------------------------------------------------------ consents
def _consent(client, h, cid, **purposes):
    body = {"consents": [{"purpose": p, "granted": g} for p, g in purposes.items()]}
    return client.post(f"{BASE}/{cid}/consents", json=body, headers=h)


def test_consents_are_versioned_and_unchanged_is_skipped(client, db, make_user, make_sign, make_contrib):
    u, h = make_user()
    c = make_contrib(u, make_sign(), "accepted")

    _consent(client, h, c.id, training=True)                       # v1
    _consent(client, h, c.id, training=True)                       # không đổi -> bỏ qua
    r = _consent(client, h, c.id, training=False)                  # v2 (thu hồi)
    assert r.status_code == 200
    assert r.json()["data"]["eligibility"]["trainingEligible"] is False

    db.expire_all()
    versions = [x.version for x in db.scalars(
        select(ConsentRecord).where(ConsentRecord.contribution_id == c.id).order_by(ConsentRecord.version))]
    assert versions == [1, 2]


def test_consent_grants_make_accepted_contribution_eligible(client, monkeypatch, make_user, make_sign, make_contrib):
    monkeypatch.setattr(settings, "COMMERCIAL_ELIGIBILITY_ENABLED", True)
    u, h = make_user()
    c = make_contrib(u, make_sign(), "accepted")

    e = _consent(client, h, c.id, training=True, commercial=True).json()["data"]["eligibility"]
    assert e["qaAccepted"] and e["trainingEligible"] and e["commercialEligible"]


def test_consent_does_not_make_unreviewed_contribution_eligible(client, make_user, make_sign, make_contrib):
    u, h = make_user()
    c = make_contrib(u, make_sign(), "uploaded")
    e = _consent(client, h, c.id, training=True).json()["data"]["eligibility"]
    assert e["uploaded"] is True and e["trainingEligible"] is False


def test_commercial_use_alias_is_accepted(client, make_user, make_sign, make_contrib):
    u, h = make_user()
    c = make_contrib(u, make_sign(), "accepted")
    r = _consent(client, h, c.id, commercial_use=True)
    assert r.status_code == 200
    assert r.json()["data"]["consents"]["commercial"] is True


def test_unknown_purpose_is_422_not_500(client, make_user, make_sign, make_contrib):
    u, h = make_user()
    c = make_contrib(u, make_sign(), "accepted")
    assert _consent(client, h, c.id, marketing=True).status_code == 422


def test_empty_consent_list_is_422(client, make_user, make_sign, make_contrib):
    u, h = make_user()
    c = make_contrib(u, make_sign(), "accepted")
    assert client.post(f"{BASE}/{c.id}/consents", json={"consents": []}, headers=h).status_code == 422


def test_get_consents_returns_current_state(client, make_user, make_sign, make_contrib):
    u, h = make_user()
    c = make_contrib(u, make_sign(), "accepted")
    _consent(client, h, c.id, training=True, storage=True)

    d = client.get(f"{BASE}/{c.id}/consents", headers=h).json()["data"]
    assert d["consents"] == {"training": True, "storage": True}


def test_cannot_touch_someone_elses_consents(client, make_user, make_sign, make_contrib):
    owner, _ = make_user()
    _, other = make_user()
    c = make_contrib(owner, make_sign(), "accepted")
    assert _consent(client, other, c.id, training=True).status_code == 404
    assert client.get(f"{BASE}/{c.id}/consents", headers=other).status_code == 404


# ------------------------------------------------------------------ data-summary
SUMMARY = "/api/v1/me/data-summary"


def test_data_summary_empty_user(client, make_user):
    _, h = make_user()
    assert client.get(SUMMARY, headers=h).json()["data"] == {
        "uploaded": 0, "qaAccepted": 0, "trainingEligible": 0, "commercialUseEligible": 0}


def test_data_summary_counts_four_separate_numbers(client, monkeypatch, make_user, make_sign, make_contrib):
    monkeypatch.setattr(settings, "COMMERCIAL_ELIGIBILITY_ENABLED", True)
    u, h = make_user()
    sign = make_sign()
    make_contrib(u, sign, "draft")                 # không tính uploaded
    make_contrib(u, sign, "uploaded")              # uploaded
    a = make_contrib(u, sign, "accepted")          # accepted + consent đủ
    b = make_contrib(u, sign, "accepted")          # accepted nhưng chưa consent
    _consent(client, h, a.id, training=True, commercial=True)

    d = client.get(SUMMARY, headers=h).json()["data"]
    assert d == {"uploaded": 3, "qaAccepted": 2, "trainingEligible": 1, "commercialUseEligible": 1}


def test_data_summary_commercial_needs_policy_switch(client, monkeypatch, make_user, make_sign, make_contrib):
    monkeypatch.setattr(settings, "COMMERCIAL_ELIGIBILITY_ENABLED", False)
    u, h = make_user()
    a = make_contrib(u, make_sign(), "accepted")
    _consent(client, h, a.id, training=True, commercial=True)

    d = client.get(SUMMARY, headers=h).json()["data"]
    assert d["trainingEligible"] == 1 and d["commercialUseEligible"] == 0


def test_data_summary_revoking_consent_updates_immediately(client, make_user, make_sign, make_contrib):
    u, h = make_user()
    a = make_contrib(u, make_sign(), "accepted")
    _consent(client, h, a.id, training=True)
    assert client.get(SUMMARY, headers=h).json()["data"]["trainingEligible"] == 1

    _consent(client, h, a.id, training=False)
    assert client.get(SUMMARY, headers=h).json()["data"]["trainingEligible"] == 0


def test_data_summary_ignores_other_users(client, make_user, make_sign, make_contrib):
    a, ha = make_user()
    b, _ = make_user()
    make_contrib(b, make_sign(), "accepted")
    assert client.get(SUMMARY, headers=ha).json()["data"]["qaAccepted"] == 0


def test_presign_normalizes_codecs_suffix(client, monkeypatch, make_user, make_sign):
    monkeypatch.setattr("app.services.storage_service.presign_put", lambda k, ct, ttl: f"https://s3.test/{k}")
    _, h = make_user()
    c = client.post("/api/v1/contributions", json={"signId": str(make_sign().id)}, headers=h).json()["data"]
    r = client.post(f"/api/v1/contributions/{c['id']}/media/presign",
                    json={"contentType": "video/webm;codecs=vp9", "sizeBytes": 10}, headers=h)
    assert r.status_code == 200
    d = r.json()["data"]
    assert d["headers"]["Content-Type"] == "video/webm" and d["objectKey"].endswith(".webm")



KEY = "req-0001-abcd"


def _create(client, h, sign, **extra):
    return client.post(BASE, json={"signId": str(sign.id), **extra}, headers=h)


def test_same_client_request_id_returns_same_contribution(client, db, make_user, make_sign):
    from sqlalchemy import func
    from app.models.contribution import Contribution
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
    a = _create(client, h1, sign, clientRequestId=KEY)
    b = _create(client, h2, sign, clientRequestId=KEY)
    assert a.status_code == b.status_code == 201
    assert a.json()["data"]["id"] != b.json()["data"]["id"]


def test_create_race_is_resolved_to_replay(client, make_user, make_sign, monkeypatch):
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


def test_config_exposes_policy_version_and_consent_rejects_stale_one(client, make_user, make_sign, make_contrib):
    version = client.get("/api/v1/config").json()["data"]["policyVersion"]
    assert version
    u, h = make_user()
    c = make_contrib(u, make_sign(), "uploaded")
    body = {"consents": [{"purpose": "training", "granted": True}]}
    ok = client.post(f"{BASE}/{c.id}/consents", json={**body, "policyVersion": version}, headers=h)
    assert ok.status_code == 200
    stale = client.post(f"{BASE}/{c.id}/consents", json={**body, "policyVersion": "old"}, headers=h)
    assert stale.status_code == 409 and stale.json()["error"]["code"] == "POLICY_VERSION_MISMATCH"
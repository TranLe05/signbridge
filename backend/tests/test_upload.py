"""Luong consent -> presign -> upload -> complete, dung storage gia (khong goi mang)."""
import uuid

import pytest

from app.models.contribution import ContributionMedia
from app.services import storage_service
from tests.helpers import grant_required

BASE = "/api/v1/contributions"
VIDEO = b"fake-mp4-bytes"


class FakeStorage:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    def presign_put(self, key: str, content_type: str, ttl_seconds: int) -> str:
        return f"https://storage.invalid/{key}"

    def head_object(self, key: str) -> dict | None:
        body = self.objects.get(key)
        if body is None:
            return None
        return {"ContentLength": len(body), "ETag": '"fake-etag"'}


@pytest.fixture
def fake_storage(monkeypatch) -> FakeStorage:
    fake = FakeStorage()
    monkeypatch.setattr(storage_service, "presign_put", fake.presign_put)
    monkeypatch.setattr(storage_service, "head_object", fake.head_object)
    return fake


def test_upload_flow(client, db, make_user, make_sign, fake_storage):
    _, headers = make_user()  # token sinh ra trong test, khong hardcode
    created = client.post(BASE, json={"signId": str(make_sign().id)}, headers=headers)
    assert created.status_code == 201, created.text
    contrib_id = created.json()["data"]["id"]
    grant_required(client, headers, contrib_id)

    presign = client.post(
        f"{BASE}/{contrib_id}/media/presign",
        json={"contentType": "video/mp4", "sizeBytes": len(VIDEO)},
        headers=headers,
    )
    assert presign.status_code == 200, presign.text
    data = presign.json()["data"]

    # Chua upload thi complete phai bi tu choi
    early = client.post(f"{BASE}/{contrib_id}/media/complete", headers=headers)
    assert early.status_code == 400
    assert early.json()["error"]["code"] == "UPLOAD_NOT_FOUND"

    fake_storage.objects[data["objectKey"]] = VIDEO  

    done = client.post(
        f"{BASE}/{contrib_id}/media/complete",
        json={"mediaId": data["mediaId"]},
        headers=headers,
    )
    assert done.status_code == 200, done.text
    assert done.json()["data"]["lifecycleStatus"] == "uploaded"

    db.expire_all()
    media = db.get(ContributionMedia, uuid.UUID(data["mediaId"]))
    assert media.size_bytes == len(VIDEO)
    assert media.upload_completed_at is not None
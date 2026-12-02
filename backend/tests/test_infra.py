import json
import logging
import uuid

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app.core.config import Settings, settings
from app.core.logging import JsonFormatter, redact
from app.models.usage import UsageDaily
from app.services import usage
from tests.helpers import grant_required
from jose import jwt as jose_jwt


# logging 
def test_redact_drops_presigned_url_query():
    out = redact("PUT https://s3.test/raw/a/b.mp4?X-Amz-Signature=abc123&X-Amz-Credential=zzz done")
    assert "abc123" not in out and "zzz" not in out and "raw/a/b.mp4" in out


def test_redact_masks_bearer_jwt_and_token_params():
    jwt = jose_jwt.encode({"sub": "1234567890"}, "test-only-key", algorithm="HS256")
    assert jwt not in redact(f"auth failed for {jwt}")
    assert "abc" not in redact("Authorization: Bearer abc.def.ghi")
    assert "SECRET" not in redact("reset link http://localhost:5173/reset-password?token=SECRET")
    assert "hunter2" not in redact("login password=hunter2 failed")


def test_json_formatter_includes_request_id_and_extras():
    rec = logging.makeLogRecord({"msg": "hello", "name": "x", "levelname": "INFO",
                                 "request_id": "rid-1", "durationMs": 3.5})
    data = json.loads(JsonFormatter().format(rec))
    assert data["requestId"] == "rid-1" and data["message"] == "hello" and data["durationMs"] == 3.5


# usage 
def test_usage_add_accumulates_per_metric(db):
    usage.add(db, usage.UPLOAD_BYTES, 100)
    usage.add(db, usage.UPLOAD_BYTES, 50)
    usage.add(db, usage.UPLOAD_OBJECTS, 1)
    db.commit()
    assert {r.metric: r.value for r in db.scalars(select(UsageDaily))} == {"upload_bytes": 150, "upload_objects": 1}


def test_complete_media_records_upload_usage_once(client, db, monkeypatch, make_user, make_sign):
    monkeypatch.setattr("app.services.storage_service.presign_put", lambda k, ct, ttl: "https://s3.test/x")
    monkeypatch.setattr("app.services.storage_service.head_object", lambda k: {"ContentLength": 1234, "ETag": '"e"'})
    _, h = make_user()
    c = client.post("/api/v1/contributions", json={"signId": str(make_sign().id)}, headers=h).json()["data"]
    grant_required(client, h, c["id"])
    client.post(f"/api/v1/contributions/{c['id']}/media/presign", headers=h)
    for _ in range(2):  # gọi complete 2 lần, chỉ được đếm 1 lần
        assert client.post(f"/api/v1/contributions/{c['id']}/media/complete", headers=h).status_code == 200

    db.expire_all()
    got = {r.metric: r.value for r in db.scalars(select(UsageDaily))}
    assert got["upload_bytes"] == 1234 and got["upload_objects"] == 1


def test_api_request_counter_flushes_at_threshold(db, monkeypatch):
    usage._buffer.clear()
    monkeypatch.setattr(settings, "USAGE_API_FLUSH_EVERY", 3)
    assert [usage.count_api_request() for _ in range(3)] == [False, False, True]
    usage.flush_api_requests()
    db.expire_all()
    assert db.scalar(select(UsageDaily.value).where(UsageDaily.metric == "api_requests")) == 3


# cấu hình an toàn 
def _kw(**extra):
    return {
        "_env_file": None,          
        "DATABASE_URL": "sqlite://",
        "JWT_SECRET": "x" * 40,
        "CORS_ORIGINS": "https://a.test",
        "S3_ACCESS_KEY": "",        
        "S3_SECRET_KEY": "",
        "LOG_REDACT": True,
        "BCRYPT_ROUNDS": 12,
        "PRESIGN_TTL_SECONDS": 600,
        **extra,                   
    }

def test_presign_ttl_is_capped_at_15_minutes():
    with pytest.raises(ValidationError):
        Settings(**_kw(PRESIGN_TTL_SECONDS=3600))


def test_production_requires_strong_secret_and_storage_keys():
    with pytest.raises(ValidationError):
        Settings(**_kw(ENV="production", JWT_SECRET="short"))
    with pytest.raises(ValidationError):
        Settings(**_kw(ENV="production"))  
    with pytest.raises(ValidationError):  
        Settings(**_kw(ENV="production", S3_ACCESS_KEY="a", S3_SECRET_KEY="b"))
    ok = Settings(**_kw(
        ENV="production", 
        S3_ACCESS_KEY="a", 
        S3_SECRET_KEY="b",
        VNPAY_TMN_CODE="TESTCODE", 
        VNPAY_HASH_SECRET="x" * 32,
        VNPAY_RETURN_URL="https://app.signbridge.id.vn/payment-result"
    ))
    assert ok.is_production and ok.LOG_REDACT is True
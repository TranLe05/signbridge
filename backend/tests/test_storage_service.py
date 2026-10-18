import pytest
from botocore.exceptions import ClientError

from app.core.config import settings
from app.core.errors import AppError
from app.services import storage_service


class _Client:
    def __init__(self, code):
        self.code = code

    def head_object(self, **kw):
        raise ClientError({"Error": {"Code": self.code}}, "HeadObject")


def test_head_object_returns_none_when_missing(monkeypatch):
    monkeypatch.setattr(storage_service, "_internal_client", lambda: _Client("404"))
    assert storage_service.head_object("raw/x") is None


def test_head_object_maps_other_errors_to_503(monkeypatch):
    monkeypatch.setattr(storage_service, "_internal_client", lambda: _Client("403"))
    with pytest.raises(AppError) as exc:
        storage_service.head_object("raw/x")
    assert exc.value.status_code == 503


def test_presigned_url_uses_public_endpoint(monkeypatch):
    monkeypatch.setattr(settings, "S3_ENDPOINT_URL", "http://minio:9000")
    monkeypatch.setattr(settings, "S3_PUBLIC_ENDPOINT_URL", "https://files.example.com")
    monkeypatch.setattr(settings, "S3_ACCESS_KEY", "a")
    monkeypatch.setattr(settings, "S3_SECRET_KEY", "b")
    storage_service._signing_client.cache_clear()
    try:
        url = storage_service.presign_put("raw/x/y.mp4", "video/mp4", 600)
        assert url.startswith("https://files.example.com/") and "minio" not in url
    finally:
        storage_service._signing_client.cache_clear()
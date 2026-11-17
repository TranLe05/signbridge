import logging
from functools import lru_cache

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import settings
from app.core.errors import AppError, ErrorCode

logger = logging.getLogger("app.storage")


def _build(endpoint_url: str):
    return boto3.client(
        "s3",
        endpoint_url=endpoint_url or None,
        aws_access_key_id=settings.S3_ACCESS_KEY or None,
        aws_secret_access_key=settings.S3_SECRET_KEY or None,
        region_name=settings.S3_REGION,
        # Đã loại bỏ 'addressing_style' để R2 tự động điều chỉnh linh hoạt
        config=Config(
            signature_version="s3v4",
            connect_timeout=3,
            read_timeout=10,
            retries={"max_attempts": 2, "mode": "standard"},
        ),
    )


@lru_cache
def _internal_client():
    return _build(settings.S3_ENDPOINT_URL)


@lru_cache
def _signing_client():
    # Sử dụng Endpoint cơ bản để tạo chữ ký tránh lỗi tên miền lệch (Mismatched Domain)
    return _build(settings.S3_ENDPOINT_URL)


def _client():
    return _internal_client()


def presign_put(key: str, content_type: str, ttl_seconds: int) -> str:
    try:
        url = _signing_client().generate_presigned_url(
            "put_object",
            Params={"Bucket": settings.S3_BUCKET, "Key": key, "ContentType": content_type},
            ExpiresIn=ttl_seconds,
        )
        return url
    except (BotoCoreError, ClientError) as exc:
        logger.error("presign failed: %s", type(exc).__name__)
        raise AppError(503, ErrorCode.SERVICE_UNAVAILABLE, "Storage service is not available") from exc


def head_object(key: str) -> dict | None:
    try:
        return _internal_client().head_object(Bucket=settings.S3_BUCKET, Key=key)
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound"):
            return None
        logger.error("head_object failed: %s", exc.response.get("Error", {}).get("Code"))
        raise AppError(503, ErrorCode.SERVICE_UNAVAILABLE, "Storage service error") from exc
    except BotoCoreError as exc:
        logger.error("head_object failed: %s", type(exc).__name__)
        raise AppError(503, ErrorCode.SERVICE_UNAVAILABLE, "Storage service is not available") from exc


def put_object(
    key: str,
    body: bytes,
    content_type: str,
    cache_control: str | None = None,
    content_encoding: str | None = None,
) -> None:
    extra: dict = {}
    if cache_control:
        extra["CacheControl"] = cache_control
    if content_encoding:
        extra["ContentEncoding"] = content_encoding
    try:
        _internal_client().put_object(
            Bucket=settings.S3_BUCKET, Key=key, Body=body, ContentType=content_type, **extra
        )
    except (BotoCoreError, ClientError) as exc:
        logger.error("put_object failed: %s", type(exc).__name__)
        raise AppError(503, ErrorCode.SERVICE_UNAVAILABLE, "Storage service is not available") from exc


def presign_get(key: str, ttl_seconds: int) -> str:
    return _signing_client().generate_presigned_url(
        "get_object", Params={"Bucket": settings.S3_BUCKET, "Key": key}, ExpiresIn=ttl_seconds
    )


def asset_url(key: str | None) -> str | None:
    """URL để trình duyệt tải asset (pose JSON, avatar).

    Không bao giờ ném lỗi: ký URL thất bại thì trả None, để một lỗi storage
    không làm hỏng cả API danh mục từ vựng."""
    if not key:
        return None
    if "://" in key:  
        return key
    if key.startswith('motions/jobs/'):
        # User-derived assets remain private even when legacy curated assets use
        # a public CDN. Existing signed links expire within five minutes.
        try:
            return presign_get(key, min(settings.PRESIGN_TTL_SECONDS, 300))
        except Exception:
            logger.warning("could not build derived motion url")
            return None
    base = settings.ASSET_PUBLIC_BASE_URL.strip().rstrip("/")
    if base:
        return f"{base}/{key}"
    try:
        return presign_get(key, getattr(settings, "ASSET_URL_TTL_SECONDS", 600))
    except Exception:
        logger.warning("could not build asset url")
        return None
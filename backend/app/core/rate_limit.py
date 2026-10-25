import threading
import time
from collections import defaultdict

from fastapi import Request

from app.core.config import settings
from app.core.errors import AppError, ErrorCode

_lock = threading.Lock()
_hits: dict[str, list[float]] = defaultdict(list)


def _client_key(request: Request, scope: str) -> str:
    ip = request.client.host if request.client else "unknown"
    return f"{scope}:{ip}"


class RateLimiter:
    def __init__(self, scope: str, limit: int, window_seconds: int) -> None:
        self.scope = scope
        self.limit = limit
        self.window = window_seconds

    def __call__(self, request: Request) -> None:
        if not settings.RATE_LIMIT_ENABLED:
            return
        key = _client_key(request, self.scope)
        now = time.monotonic()
        with _lock:
            bucket = [t for t in _hits[key] if now - t < self.window]
            if len(bucket) >= self.limit:
                retry_after = int(self.window - (now - bucket[0])) + 1
                _hits[key] = bucket
                raise AppError(
                    429,
                    ErrorCode.RATE_LIMITED,
                    "Too many requests, please try again later",
                    {"retryAfterSeconds": retry_after},
                )
            bucket.append(now)
            _hits[key] = bucket


def reset_rate_limits() -> None:
    """Dung trong test."""
    with _lock:
        _hits.clear()


# Giới hạn tốc độ dùng chung cho các endpoint
limit_redeem = RateLimiter("rewards:redeem", limit=10, window_seconds=60)
limit_presign = RateLimiter("contrib:presign", limit=20, window_seconds=60)

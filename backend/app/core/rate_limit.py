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
limit_payment = RateLimiter("payment:create", limit=5, window_seconds=60)




_fails: dict[str, list[float]] = defaultdict(list)
LOGIN_MAX_FAILS, LOGIN_WINDOW = 5, 900   # 5 lần sai / 15 phút

def check_login_lock(email: str) -> None:
    now = time.monotonic()
    key = email.strip().lower()
    with _lock:
        _fails[key] = [t for t in _fails[key] if now - t < LOGIN_WINDOW]
        if len(_fails[key]) >= LOGIN_MAX_FAILS:
            raise AppError(429, ErrorCode.RATE_LIMITED,
                           "Too many failed attempts, please try again later",
                           {"retryAfterSeconds": LOGIN_WINDOW})

def record_login_failure(email: str) -> None:
    with _lock:
        _fails[email.strip().lower()].append(time.monotonic())

def clear_login_failures(email: str) -> None:
    with _lock:
        _fails.pop(email.strip().lower(), None)
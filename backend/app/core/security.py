import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
from jose import JWTError, jwt

from app.core.config import settings

_BCRYPT_MAX_BYTES = 72
_PASSWORD_PREFIX = "bcrypt-sha256-v1$"


def hash_password(raw: str) -> str:
    # Versioned prehash preserves every UTF-8 byte; hexadecimal avoids NUL bytes
    # and remains below bcrypt's 72-byte input limit.
    payload = hashlib.sha256(raw.encode("utf-8")).hexdigest().encode("ascii")
    return _PASSWORD_PREFIX + bcrypt.hashpw(payload, bcrypt.gensalt(rounds=settings.BCRYPT_ROUNDS)).decode("ascii")


def verify_password(raw: str, hashed: str) -> bool:
    try:
        if hashed.startswith(_PASSWORD_PREFIX):
            payload = hashlib.sha256(raw.encode("utf-8")).hexdigest().encode("ascii")
            return bcrypt.checkpw(payload, hashed[len(_PASSWORD_PREFIX):].encode("ascii"))
        # Existing accounts retain their historical verification format. A
        # password reset writes the new format without a destructive migration.
        return bcrypt.checkpw(raw.encode("utf-8")[:_BCRYPT_MAX_BYTES], hashed.encode("ascii"))
    except (ValueError, TypeError, AttributeError, UnicodeError):
        return False


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def create_access_token(user_id: uuid.UUID, session_id: uuid.UUID) -> tuple[str, int]:
    expires_in = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    issued = now_utc()
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "sid": str(session_id),
        "typ": "access",
        "iat": int(issued.timestamp()),
        "exp": int((issued + timedelta(seconds=expires_in)).timestamp()),
    }
    token = jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)
    return token, expires_in


def decode_access_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except JWTError:
        return None
    if payload.get("typ") != "access":
        return None
    return payload


def generate_opaque_token(nbytes: int = 48) -> str:
    return secrets.token_urlsafe(nbytes)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def tokens_match(raw: str, stored_hash: str) -> bool:
    return hmac.compare_digest(hash_token(raw), stored_hash)



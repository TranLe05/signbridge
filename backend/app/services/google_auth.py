import threading
import time
from dataclasses import dataclass

import httpx
from jose import jwt
from jose.exceptions import JWTError

from app.core.config import settings
from app.core.errors import AppError, ErrorCode

_JWKS_TTL_SECONDS = 3600
_lock = threading.Lock()
_jwks_cache: dict = {"keys": None, "fetched_at": 0.0}


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    email_verified: bool
    name: str | None
    picture: str | None


def _invalid(message: str, details=None) -> AppError:
    return AppError(401, ErrorCode.INVALID_GOOGLE_TOKEN, message, details)


def _get_jwks() -> dict:
    with _lock:
        fresh = _jwks_cache["keys"] and (time.time() - _jwks_cache["fetched_at"] < _JWKS_TTL_SECONDS)
        if fresh:
            return _jwks_cache["keys"]
    try:
        response = httpx.get(settings.GOOGLE_JWKS_URI, timeout=5.0)
        response.raise_for_status()
        keys = response.json()
    except httpx.HTTPError as exc:
        raise AppError(
            503, ErrorCode.SERVICE_UNAVAILABLE, "Cannot reach Google identity service"
        ) from exc
    with _lock:
        _jwks_cache["keys"] = keys
        _jwks_cache["fetched_at"] = time.time()
    return keys


def verify_google_id_token(id_token: str) -> GoogleIdentity:
    audiences = settings.google_client_ids
    if not audiences:
        raise AppError(
            503, ErrorCode.SERVICE_UNAVAILABLE, "Google sign-in is not configured on this server"
        )
    try:
        claims = jwt.decode(
            id_token,
            _get_jwks(),
            algorithms=["RS256"],
            audience=audiences[0] if len(audiences) == 1 else None,
            options={
                "verify_aud": len(audiences) == 1,
                "verify_at_hash": False,
            },
        )
    except JWTError as exc:
        raise _invalid("Google ID token is invalid or expired") from exc

    if claims.get("iss") not in settings.google_issuers:
        raise _invalid("Unexpected token issuer")
    aud = claims.get("aud")
    aud_values = aud if isinstance(aud, list) else [aud]
    if not any(a in audiences for a in aud_values):
        raise _invalid("Token audience does not match any configured client id")
    if not claims.get("sub"):
        raise _invalid("Token has no subject")
    if not claims.get("email"):
        raise _invalid("Token has no email claim")
    if not claims.get("email_verified"):
        raise _invalid("Google account email is not verified")

    return GoogleIdentity(
        sub=claims["sub"],
        email=claims["email"].lower(),
        email_verified=True,
        name=claims.get("name"),
        picture=claims.get("picture"),
    )

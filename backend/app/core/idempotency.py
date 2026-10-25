import re

from app.core.errors import AppError, ErrorCode

_KEY = re.compile(r"^[A-Za-z0-9_.:-]{8,64}$")


def clean_key(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    if not value:
        return None
    if not _KEY.match(value):
        raise AppError(
            422, ErrorCode.VALIDATION_ERROR, "Invalid idempotency key",
            [{"field": "clientRequestId", "message": "8-64 chars: letters, digits, _ . : -"}],
        )
    return value
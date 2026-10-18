import json
import logging
import re
import sys
from datetime import datetime, timezone

from app.core.config import settings
from app.core.context import peek_request_id

# Presigned URL mang chữ ký trong query string -> bỏ nguyên query của mọi URL đầy đủ.
_URL_QUERY = re.compile(r"(https?://[^\s\"'?]+)\?[^\s\"']*")
_SENSITIVE_PARAM = re.compile(
    r"(?i)\b(refresh_token|access_token|id_token|token|password|secret|signature|sig|authorization)=([^&\s\"']+)"
)
_BEARER = re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/=-]+")
_JWT = re.compile(r"\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*")


def redact(text: str) -> str:
    text = _URL_QUERY.sub(r"\1?[REDACTED]", text)
    text = _SENSITIVE_PARAM.sub(r"\1=[REDACTED]", text)
    text = _BEARER.sub("Bearer [REDACTED]", text)
    return _JWT.sub("[REDACTED_JWT]", text)


def _scrub(text: str) -> str:
    return redact(text) if settings.LOG_REDACT else text


class RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if not getattr(record, "request_id", None):
            record.request_id = peek_request_id() or None
        return True


class RedactFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if settings.LOG_REDACT:
            record.msg = redact(record.getMessage())
            record.args = ()
        return True


_RESERVED = set(vars(logging.makeLogRecord({}))) | {"message", "asctime", "request_id"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "ts": datetime.fromtimestamp(record.created, timezone.utc).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "requestId": getattr(record, "request_id", None),
            "message": record.getMessage(),
        }
        for key, value in record.__dict__.items():
            if key not in _RESERVED and not key.startswith("_"):
                payload[key] = value
        if record.exc_info:
            payload["exception"] = _scrub(self.formatException(record.exc_info))
        return json.dumps(payload, ensure_ascii=False, default=str)


class TextFormatter(logging.Formatter):
    def __init__(self) -> None:
        super().__init__("%(asctime)s %(levelname)s %(name)s %(message)s rid=%(request_id)s")

    def formatException(self, ei) -> str:
        return _scrub(super().formatException(ei))


_FLAG = "_signbridge_handler"


def configure_logging() -> None:
    root = logging.getLogger()
    for h in list(root.handlers):
        if getattr(h, _FLAG, False):
            root.removeHandler(h)

    handler = logging.StreamHandler(sys.stdout)
    setattr(handler, _FLAG, True)
    handler.addFilter(RequestIdFilter())
    handler.addFilter(RedactFilter())
    handler.setFormatter(JsonFormatter() if settings.LOG_FORMAT == "json" else TextFormatter())
    root.addHandler(handler)
    root.setLevel(settings.LOG_LEVEL.upper())

    # Các thư viện này có thể log URL đầy đủ (kể cả URL có chữ ký).
    for noisy in ("httpx", "httpcore", "botocore", "boto3", "urllib3", "s3transfer"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
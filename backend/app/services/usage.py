import logging
import threading
from collections import Counter
from datetime import date, datetime, timezone

from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.usage import UsageDaily

logger = logging.getLogger("app.usage")

UPLOAD_BYTES = "upload_bytes"
UPLOAD_OBJECTS = "upload_objects"
API_REQUESTS = "api_requests"
PAYWALL_HITS = "paywall_hits"

_lock = threading.Lock()
_buffer: Counter = Counter()


def _today() -> date:
    return datetime.now(timezone.utc).date()


def add(db: Session, metric: str, amount: int, day: date | None = None) -> None:
    if amount <= 0:
        return
    insert = postgresql.insert if db.get_bind().dialect.name == "postgresql" else sqlite.insert
    stmt = insert(UsageDaily).values(day=day or _today(), metric=metric, value=amount)
    stmt = stmt.on_conflict_do_update(
        index_elements=["day", "metric"],
        set_={"value": UsageDaily.value + stmt.excluded.value},
    )
    db.execute(stmt)


def count_api_request() -> bool:
    every = settings.USAGE_API_FLUSH_EVERY
    if every <= 0:
        return False
    with _lock:
        _buffer[_today()] += 1
        return sum(_buffer.values()) >= every


def flush_api_requests() -> None:
    from app.db.database import SessionLocal

    with _lock:
        snapshot = dict(_buffer)
        _buffer.clear()
    if not snapshot:
        return
    try:
        with SessionLocal() as db:
            for day, n in snapshot.items():
                add(db, API_REQUESTS, n, day)
            db.commit()
    except Exception:  # đếm chi phí là best-effort, không được làm hỏng request
        logger.warning("usage flush failed", exc_info=True)
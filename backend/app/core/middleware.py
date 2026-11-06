import asyncio
import logging
import re
import time

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.core.context import set_request_id
from app.services import usage

_RID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")

logger = logging.getLogger("app.request")

class RequestContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        raw = request.headers.get("X-Request-Id")
        rid = set_request_id(raw if raw and _RID.fullmatch(raw) else None)
        started = time.perf_counter()
        status = 500
        
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["X-Request-Id"] = rid
            response.headers["X-Content-Type-Options"] = "nosniff"
            response.headers["X-Frame-Options"] = "DENY"
            response.headers["Referrer-Policy"] = "no-referrer"
            return response
        finally:
            logger.info(
                f"{request.method} {request.url.path} -> {status}",
                extra={"method": request.method, "path": request.url.path, "status": status,
                       "durationMs": round((time.perf_counter() - started) * 1000, 1)},
            )
            if usage.count_api_request():
                asyncio.get_running_loop().run_in_executor(None, usage.flush_api_requests)
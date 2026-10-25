import asyncio
import logging
import time

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.core.context import set_request_id
from app.services import usage

logger = logging.getLogger("app.request")


class RequestContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        rid = set_request_id(request.headers.get("X-Request-Id"))
        started = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
        response.headers["X-Request-Id"] = rid
        logger.info(
            f"{request.method} {request.url.path} -> {response.status_code}",
            extra={  # chỉ path, KHÔNG ghi query string
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "durationMs": elapsed_ms,
            },
        )
        if usage.count_api_request():
            asyncio.get_running_loop().run_in_executor(None, usage.flush_api_requests)
        return response
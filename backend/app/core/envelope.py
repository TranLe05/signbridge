import math
from typing import Any, Optional, Sequence

from fastapi import Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse

from app.core.context import get_request_id
from app.schemas.common import Meta, PageMeta


def _meta() -> dict:
    return jsonable_encoder(Meta(request_id=get_request_id()), by_alias=True)


def success(data: Any, status_code: int = 200) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"data": jsonable_encoder(data, by_alias=True), "meta": _meta()},
    )


def paginated(items: Sequence[Any], page: int, page_size: int, total_items: int) -> JSONResponse:
    meta = PageMeta(
        request_id=get_request_id(),
        page=page,
        page_size=page_size,
        total_items=total_items,
        total_pages=math.ceil(total_items / page_size) if page_size else 0,
    )
    return JSONResponse(
        status_code=200,
        content={
            "data": {"items": jsonable_encoder(items, by_alias=True)},
            "meta": jsonable_encoder(meta, by_alias=True),
        },
    )


def error(status_code: int, code: str, message: str, details: Optional[Any] = None) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "error": {"code": code, "message": message, "details": jsonable_encoder(details)},
            "meta": _meta(),
        },
    )

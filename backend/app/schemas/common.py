from datetime import datetime, timezone
from typing import Any, Generic, List, Optional, TypeVar

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

T = TypeVar("T")


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


class Meta(CamelModel):
    request_id: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class PageMeta(Meta):
    page: int
    page_size: int
    total_items: int
    total_pages: int


class SuccessResponse(CamelModel, Generic[T]):
    data: T
    meta: Meta


class ErrorBody(CamelModel):
    code: str
    message: str
    details: Optional[Any] = None


class ErrorResponse(CamelModel):
    error: ErrorBody
    meta: Meta


class PaginatedData(CamelModel, Generic[T]):
    items: List[T]

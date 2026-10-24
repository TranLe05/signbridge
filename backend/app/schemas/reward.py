from typing import Optional

from pydantic import Field

from app.schemas.common import CamelModel


class RedeemReq(CamelModel):
    client_request_id: Optional[str] = Field(default=None, max_length=64)
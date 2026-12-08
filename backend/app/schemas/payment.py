from datetime import datetime
from typing import Optional, Any
import uuid

from pydantic import ConfigDict, Field

from app.schemas.common import CamelModel


class CreatePaymentReq(CamelModel):
    # model_config = ConfigDict(
    #     json_schema_extra={
    #         "example": {
    #             "planId": "pro_1m"
    #         }
    #     }
    # )
    plan_id: str = Field(min_length=1, max_length=30)
    organization_id: uuid.UUID | None = Field(default=None)


class PaymentCreateOut(CamelModel):
    payment_url: str
    order_id: str
    expires_at: datetime


class PaymentStatusOut(CamelModel):
    order_id: str
    status: str
    plan_id: str
    amount: int
    paid_at: Optional[datetime] = None
    paid_pro_until: Optional[datetime] = None


class PlanOut(CamelModel):
    id: str
    kind: str
    label: str
    amount: int
    days: int
    seat_limit: Optional[int] = None
    self_serve: bool
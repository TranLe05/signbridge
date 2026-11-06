from datetime import datetime
from typing import Optional

from pydantic import Field

from app.schemas.common import CamelModel


class CreatePaymentReq(CamelModel):
    plan_id: str = Field(min_length=1, max_length=30)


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
    amount: Optional[int] = None
    days: int
    account_type: str = "personal"
    billing_cycle: str = "monthly"
    available: bool = False

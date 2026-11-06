from datetime import datetime
from typing import Literal, Optional
from pydantic import Field, EmailStr
from app.schemas.common import CamelModel

class CreateOrgReq(CamelModel):
    name: str = Field(min_length=2, max_length=200)
    contact_email: Optional[EmailStr] = None

class JoinOrgReq(CamelModel):
    join_code: str = Field(min_length=1)

class OrgMeOut(CamelModel):
    id: str
    name: str
    role: str
    join_code: Optional[str] = None
    plan_id: Optional[str] = None
    seat_limit: Optional[int] = None
    seats_used: int = 0

class MemberOut(CamelModel):
    user_id: str
    display_name: Optional[str]
    email: str
    role: str
    joined_at: datetime

class AdminSubscriptionReq(CamelModel):
    plan_id: Literal["b2b_pilot", "b2b_annual"]
    seat_limit: int = Field(gt=0, le=100000)
    days: int = Field(default=365, gt=0, le=1100)
    amount: int = Field(ge=0)                       
    proposal_ref: str = Field(min_length=1, max_length=100)
    scope_notes: str = Field(min_length=1, max_length=4000)
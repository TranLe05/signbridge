from datetime import datetime

from pydantic import EmailStr, ConfigDict, Field, field_validator, model_validator

from app.schemas.common import CamelModel
from typing import Literal, Optional


class RegisterRequest(CamelModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    display_name: Optional[str] = Field(default=None, max_length=120)
    account_type: Literal['personal', 'business'] = 'personal'
    billing_cycle: Literal['monthly', 'yearly'] = 'monthly'
    organization_name: Optional[str] = Field(default=None, max_length=150)

    @model_validator(mode='after')
    def require_organization(self):
        self.organization_name = (self.organization_name or '').strip() or None
        if self.account_type == 'business' and not self.organization_name:
            raise ValueError('Business accounts require an organization name')
        return self


    @field_validator("password")
    @classmethod
    def _strength(cls, v: str) -> str:
        if v.isdigit() or v.isalpha():
            raise ValueError("Password must contain both letters and numbers")
        return v


class LoginRequest(CamelModel):
    email: EmailStr
    password: str


class GoogleLoginRequest(CamelModel):
    id_token: str


class RefreshRequest(CamelModel):
    refresh_token: str


class LogoutRequest(CamelModel):
    refresh_token: Optional[str] = None
    all_devices: bool = False


class EmailRequest(CamelModel):
    email: EmailStr



class ResetPasswordRequest(CamelModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class UserSummary(CamelModel):
    id: str
    email: EmailStr
    display_name: Optional[str] = None
    auth_provider: str
    email_verified: bool
    preferred_region: Optional[str] = None
    user_mode: Optional[str] = None
    account_type: Literal["personal", "business"] = "personal"
    billing_cycle: Literal["monthly", "yearly"] = "monthly"
    organization_name: Optional[str] = None
    paid_plan_id: Optional[str] = None
    role: str = "user"
    reward_pro_until: Optional[datetime] = None
    paid_pro_until: Optional[datetime] = None
    is_pro: bool = False
    pro_source: Optional[Literal["paid", "reward"]] = None
    created_at: datetime

class TokenPair(CamelModel):  
    access_token: str
    refresh_token: str
    token_type: str = "Bearer"
    expires_in: int
    user: UserSummary


class MessageResponse(CamelModel):
    message: str


class UpdateProfileRequest(CamelModel):
    model_config = ConfigDict(extra="forbid")

    account_type: Optional[Literal["personal", "business"]] = None
    billing_cycle: Optional[Literal["monthly", "yearly"]] = None
    organization_name: Optional[str] = Field(default=None, max_length=150)

    display_name: Optional[str] = Field(default=None, max_length=120)
    preferred_region: Optional[str] = Field(default=None, max_length=20)
    user_mode: Optional[str] = Field(default=None, max_length=30)

    @field_validator("display_name")
    @classmethod
    def _display_name_not_blank(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip()
        if not v:
            raise ValueError("displayName must not be blank (send null to clear it)")
        return v

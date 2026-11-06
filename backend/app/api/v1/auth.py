import logging

from fastapi import APIRouter, BackgroundTasks, Depends, Request
from sqlalchemy.orm import Session

from app.api.deps import client_info, get_current_user
from app.api.v1.me import build_me_payload
from app.core.envelope import success
from app.core.rate_limit import RateLimiter, check_login_lock, clear_login_failures, record_login_failure
from app.db.database import get_db
from app.models.user import User
from app.schemas.auth import (
    EmailRequest,
    GoogleLoginRequest,
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
)
from app.services import auth_service, email_service
from app.services.google_auth import verify_google_id_token
from app.core.errors import UnauthorizedError

logger = logging.getLogger("app.auth")

router = APIRouter(prefix="/auth", tags=["auth"])

# Rate limit chặt cho các endpoint có thể bị brute-force / spam email.
limit_login = RateLimiter("auth:login", limit=10, window_seconds=60)
limit_register = RateLimiter("auth:register", limit=5, window_seconds=300)
limit_email = RateLimiter("auth:email", limit=3, window_seconds=300)
limit_refresh = RateLimiter("auth:refresh", limit=30, window_seconds=60)


def _send_reset_safe(to: str, token: str) -> None:
    """Chạy sau khi đã trả response; lỗi gửi mail không được làm hỏng request."""
    try:
        email_service.send_password_reset_email(to, token)
    except Exception:
        logger.exception("Failed to send password reset email")


@router.post("/register", dependencies=[Depends(limit_register)])
def register(body: RegisterRequest, db: Session = Depends(get_db)):
    user = auth_service.register(db, body.email, body.password, body.display_name,
                                 body.account_type, body.billing_cycle, body.organization_name)
    return success({"user": user, "verificationRequired": False}, status_code=201)


@router.post("/login", dependencies=[Depends(limit_login)])
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    check_login_lock(body.email)
    user_agent, ip = client_info(request)
    try:
        data = auth_service.login(db, body.email, body.password, user_agent, ip)
    except UnauthorizedError:
        record_login_failure(body.email)
        raise
    clear_login_failures(body.email)
    return success(data)


@router.post("/google", dependencies=[Depends(limit_login)])
def login_google(body: GoogleLoginRequest, request: Request, db: Session = Depends(get_db)):
    identity = verify_google_id_token(body.id_token)
    user_agent, ip = client_info(request)
    return success(auth_service.login_with_google(db, identity, user_agent, ip))


@router.post("/refresh", dependencies=[Depends(limit_refresh)])
def refresh(body: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    user_agent, ip = client_info(request)
    return success(auth_service.refresh(db, body.refresh_token, user_agent, ip))


@router.post("/logout")
def logout(
    body: LogoutRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    auth_service.logout(db, current_user.id, body.refresh_token, body.all_devices)
    return success({"message": "Logged out"})


@router.post("/forgot-password", dependencies=[Depends(limit_email)])
def forgot_password(body: EmailRequest, background: BackgroundTasks, db: Session = Depends(get_db)):
    pending = auth_service.forgot_password(db, body.email)   # (email, token) hoặc None
    if pending:
        background.add_task(_send_reset_safe, *pending)
    return success({"message": "If the account exists, a reset email has been sent"})


@router.post("/reset-password", dependencies=[Depends(limit_email)])
def reset_password(body: ResetPasswordRequest, db: Session = Depends(get_db)):
    auth_service.reset_password(db, body.token, body.new_password)
    return success({"message": "Password has been reset"})


@router.get("/me", deprecated=True)
def me(current_user: User = Depends(get_current_user)):
    return success(build_me_payload(current_user))

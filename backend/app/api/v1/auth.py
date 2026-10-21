from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.deps import client_info, get_current_user
from app.core.envelope import success
from app.core.rate_limit import RateLimiter
from app.db.database import get_db
from app.models.user import User
import app.schemas.auth
from app.services import auth_service
from app.services.google_auth import verify_google_id_token
from app.api.v1.me import build_me_payload

import logging
from fastapi import APIRouter, BackgroundTasks, Depends, Request
from app.services import auth_service, email_service



router = APIRouter(prefix="/auth", tags=["auth"])

# Rate limit chat cho cac endpoint co the bi brute-force / spam email.
limit_login = RateLimiter("auth:login", limit=10, window_seconds=60)
limit_register = RateLimiter("auth:register", limit=5, window_seconds=300)
limit_email = RateLimiter("auth:email", limit=3, window_seconds=300)
limit_refresh = RateLimiter("auth:refresh", limit=30, window_seconds=60)




logger = logging.getLogger("app.auth")


def _send_reset_safe(to: str, token: str) -> None:
    try:
        email_service.send_password_reset_email(to, token)
    except Exception:
        logger.exception("Failed to send password reset email")


@router.post("/forgot-password", dependencies=[Depends(limit_email)])
def forgot_password(body: app.schemas.auth.EmailRequest, background: BackgroundTasks, db: Session = Depends(get_db)):
    pending = auth_service.forgot_password(db, body.email)
    if pending:
        background.add_task(_send_reset_safe, *pending)
    return success({"message": "If the account exists, a reset email has been sent"})




@router.post("/register", dependencies=[Depends(limit_register)])
def register(body: app.schemas.auth.RegisterRequest, db: Session = Depends(get_db)):
    user = auth_service.register(db, body.email, body.password, body.display_name)
    return success({"user": user, "verificationRequired": False}, status_code=201)


@router.post("/login", dependencies=[Depends(limit_login)])
def login(body: app.schemas.auth.LoginRequest, request: Request, db: Session = Depends(get_db)):
    user_agent, ip = client_info(request)
    return success(auth_service.login(db, body.email, body.password, user_agent, ip))


@router.post("/google", dependencies=[Depends(limit_login)])
def login_google(body: app.schemas.auth.GoogleLoginRequest, request: Request, db: Session = Depends(get_db)):
    identity = verify_google_id_token(body.id_token)
    user_agent, ip = client_info(request)
    return success(auth_service.login_with_google(db, identity, user_agent, ip))


@router.post("/refresh", dependencies=[Depends(limit_refresh)])
def refresh(body: app.schemas.auth.RefreshRequest, request: Request, db: Session = Depends(get_db)):
    user_agent, ip = client_info(request)
    return success(auth_service.refresh(db, body.refresh_token, user_agent, ip))


@router.post("/logout")
def logout(
    body: app.schemas.auth.LogoutRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    auth_service.logout(db, current_user.id, body.refresh_token, body.all_devices)
    return success({"message": "Logged out"})


@router.post("/forgot-password", dependencies=[Depends(limit_email)])
def forgot_password(body: app.schemas.auth.EmailRequest, db: Session = Depends(get_db)):
    auth_service.forgot_password(db, body.email)
    return success({"message": "If the account exists, a reset email has been sent"})


@router.post("/reset-password", dependencies=[Depends(limit_email)])
def reset_password(body: app.schemas.auth.ResetPasswordRequest, db: Session = Depends(get_db)):
    auth_service.reset_password(db, body.token, body.new_password)
    return success({"message": "Password has been reset"})


@router.get("/me", deprecated=True)
def me(current_user: User = Depends(get_current_user)):
    return success(build_me_payload(current_user))

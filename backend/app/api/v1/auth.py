from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.deps import client_info, get_current_user
from app.core.envelope import success
from app.core.rate_limit import RateLimiter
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
    VerifyEmailRequest,
)
from app.services import auth_service
from app.services.google_auth import verify_google_id_token

router = APIRouter(prefix="/auth", tags=["auth"])

# Rate limit chat cho cac endpoint co the bi brute-force / spam email.
limit_login = RateLimiter("auth:login", limit=10, window_seconds=60)
limit_register = RateLimiter("auth:register", limit=5, window_seconds=300)
limit_email = RateLimiter("auth:email", limit=3, window_seconds=300)
limit_refresh = RateLimiter("auth:refresh", limit=30, window_seconds=60)


@router.post("/register", dependencies=[Depends(limit_register)])
def register(body: RegisterRequest, db: Session = Depends(get_db)):
    user = auth_service.register(db, body.email, body.password, body.display_name)
    return success({"user": user, "verificationRequired": True}, status_code=201)


@router.post("/verify-email")
def verify_email(body: VerifyEmailRequest, db: Session = Depends(get_db)):
    user = auth_service.verify_email(db, body.token)
    return success({"user": user})


@router.post("/resend-verification", dependencies=[Depends(limit_email)])
def resend_verification(body: EmailRequest, db: Session = Depends(get_db)):
    auth_service.resend_verification(db, body.email)
    # Luon tra 200 voi cung message -> khong lo email nao ton tai.
    return success({"message": "If the account exists and is unverified, an email has been sent"})


@router.post("/login", dependencies=[Depends(limit_login)])
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    user_agent, ip = client_info(request)
    return success(auth_service.login(db, body.email, body.password, user_agent, ip))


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
def forgot_password(body: EmailRequest, db: Session = Depends(get_db)):
    auth_service.forgot_password(db, body.email)
    return success({"message": "If the account exists, a reset email has been sent"})


@router.post("/reset-password", dependencies=[Depends(limit_email)])
def reset_password(body: ResetPasswordRequest, db: Session = Depends(get_db)):
    auth_service.reset_password(db, body.token, body.new_password)
    return success({"message": "Password has been reset"})


@router.get("/me")
def me(current_user: User = Depends(get_current_user)):
    return success({"user": auth_service.to_summary(current_user)})

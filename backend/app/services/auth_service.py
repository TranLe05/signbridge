import uuid
from datetime import timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError, ConflictError, ErrorCode, UnauthorizedError
from app.core.security import (
    as_utc,
    create_access_token,
    generate_opaque_token,
    hash_password,
    hash_token,
    now_utc,
    verify_password,
)
from app.models.user import AuthSession, User, UserToken
from app.schemas.auth import TokenPair, UserSummary
from app.services import email_service
from app.services.google_auth import GoogleIdentity

EMAIL_VERIFICATION = "email_verification"
PASSWORD_RESET = "password_reset"


# helpers
def to_summary(user: User) -> UserSummary:
    return UserSummary(
        id=str(user.id),
        email=user.email,
        display_name=user.display_name,
        auth_provider=user.auth_provider,
        email_verified=user.is_email_verified,
        created_at=user.created_at,
    )


def _get_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == email.lower()))


def _issue_session(db: Session, user: User, user_agent: str | None, ip: str | None) -> TokenPair:
    session = AuthSession(
        user_id=user.id,
        refresh_token_hash="",  # gan sau khi co id
        expires_at=now_utc() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        user_agent=(user_agent or "")[:255] or None,
        ip_address=(ip or "")[:64] or None,
    )
    raw_refresh = generate_opaque_token()
    session.refresh_token_hash = hash_token(raw_refresh)
    db.add(session)
    db.flush()

    access_token, expires_in = create_access_token(user.id, session.id)
    user.last_login_at = now_utc()
    db.commit()
    return TokenPair(
        access_token=access_token,
        refresh_token=raw_refresh,
        expires_in=expires_in,
        user=to_summary(user),
    )


def _create_one_time_token(db: Session, user: User, purpose: str, ttl: timedelta) -> str:
    # Vo hieu hoa token cu cung purpose -> chi token moi nhat con dung duoc.
    db.execute(
        update(UserToken)
        .where(
            UserToken.user_id == user.id,
            UserToken.purpose == purpose,
            UserToken.consumed_at.is_(None),
        )
        .values(consumed_at=now_utc())
    )
    raw = generate_opaque_token(32)
    db.add(
        UserToken(
            user_id=user.id,
            purpose=purpose,
            token_hash=hash_token(raw),
            expires_at=now_utc() + ttl,
        )
    )
    db.commit()
    return raw


def _consume_one_time_token(db: Session, raw: str, purpose: str) -> User:
    record = db.scalar(
        select(UserToken).where(
            UserToken.token_hash == hash_token(raw), UserToken.purpose == purpose
        )
    )
    if record is None or record.consumed_at is not None or as_utc(record.expires_at) <= now_utc():
        raise AppError(400, ErrorCode.INVALID_TOKEN, "Token is invalid, used or expired")
    record.consumed_at = now_utc()
    user = db.get(User, record.user_id)
    if user is None or not user.is_active:
        raise AppError(400, ErrorCode.INVALID_TOKEN, "Token is invalid")
    return user


def _revoke_all_sessions(db: Session, user_id: uuid.UUID) -> None:
    db.execute(
        update(AuthSession)
        .where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=now_utc())
    )


# flows
def register(db: Session, email: str, password: str, display_name: str | None) -> UserSummary:
    email = email.lower()
    existing = _get_by_email(db, email)
    if existing is not None:
        if existing.auth_provider == "google":
            # Khong tu dong gan password vao tai khoan Google
            raise ConflictError(
                "This email is already registered with Google sign-in",
                details={"code": ErrorCode.ACCOUNT_EXISTS_WITH_GOOGLE},
            )
        raise ConflictError(
            "This email is already registered",
            details={"code": ErrorCode.EMAIL_ALREADY_REGISTERED},
        )

    user = User(
        email=email,
        password_hash=hash_password(password),
        display_name=display_name,
        auth_provider="password",
    )
    db.add(user)
    db.commit()

    raw = _create_one_time_token(
        db, user, EMAIL_VERIFICATION, timedelta(hours=settings.EMAIL_VERIFICATION_EXPIRE_HOURS)
    )
    email_service.send_verification_email(user.email, raw)
    return to_summary(user)


def verify_email(db: Session, token: str) -> UserSummary:
    user = _consume_one_time_token(db, token, EMAIL_VERIFICATION)
    if user.email_verified_at is None:
        user.email_verified_at = now_utc()
    db.commit()
    return to_summary(user)


def resend_verification(db: Session, email: str) -> None:
    user = _get_by_email(db, email)
    # Im lang neu email khong ton tai -> khong lo danh sach user.
    if user is None or not user.is_active or user.is_email_verified:
        return
    raw = _create_one_time_token(
        db, user, EMAIL_VERIFICATION, timedelta(hours=settings.EMAIL_VERIFICATION_EXPIRE_HOURS)
    )
    email_service.send_verification_email(user.email, raw)


def login(db: Session, email: str, password: str, user_agent: str | None, ip: str | None) -> TokenPair:
    user = _get_by_email(db, email)
    # Thong bao giong nhau cho sai email va sai password.
    if user is None or user.password_hash is None or not verify_password(password, user.password_hash):
        raise UnauthorizedError("Invalid email or password", code=ErrorCode.INVALID_CREDENTIALS)
    if not user.is_active:
        raise AppError(403, ErrorCode.ACCOUNT_DISABLED, "Account is disabled")
    if settings.REQUIRE_EMAIL_VERIFIED_TO_LOGIN and not user.is_email_verified:
        raise AppError(403, ErrorCode.EMAIL_NOT_VERIFIED, "Email address is not verified")
    return _issue_session(db, user, user_agent, ip)


def login_with_google(
    db: Session, identity: GoogleIdentity, user_agent: str | None, ip: str | None
) -> TokenPair:
    user = db.scalar(select(User).where(User.google_sub == identity.sub))

    if user is None:
        by_email = _get_by_email(db, identity.email)
        if by_email is not None:
            # KHONG silent merge. FE phai cho user dang nhap bang password roi link thu cong.
            raise ConflictError(
                "An account with this email already exists. Sign in with your password to link Google.",
                details={"code": ErrorCode.ACCOUNT_EXISTS_WITH_PASSWORD, "email": identity.email},
            )
        user = User(
            email=identity.email,
            password_hash=None,
            display_name=identity.name,
            auth_provider="google",
            google_sub=identity.sub,
            email_verified_at=now_utc(),
        )
        db.add(user)
        db.commit()

    if not user.is_active:
        raise AppError(403, ErrorCode.ACCOUNT_DISABLED, "Account is disabled")
    if user.email_verified_at is None:
        user.email_verified_at = now_utc()
    return _issue_session(db, user, user_agent, ip)


def refresh(db: Session, raw_refresh: str, user_agent: str | None, ip: str | None) -> TokenPair:
    session = db.scalar(
        select(AuthSession).where(AuthSession.refresh_token_hash == hash_token(raw_refresh))
    )
    if session is None:
        raise UnauthorizedError("Refresh token is invalid", code=ErrorCode.INVALID_TOKEN)

    if session.revoked_at is not None:
        # Token da rotate nhung bi dung lai -> coi nhu bi danh cap, cat toan bo session.
        _revoke_all_sessions(db, session.user_id)
        db.commit()
        raise UnauthorizedError("Refresh token was already used", code=ErrorCode.TOKEN_REVOKED)

    if as_utc(session.expires_at) <= now_utc():
        raise UnauthorizedError("Refresh token has expired", code=ErrorCode.TOKEN_EXPIRED)

    user = db.get(User, session.user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("Account is not available", code=ErrorCode.UNAUTHORIZED)

    pair = _issue_session(db, user, user_agent, ip)
    session.revoked_at = now_utc()
    db.commit()
    return pair


def logout(db: Session, user_id: uuid.UUID, raw_refresh: str | None, all_devices: bool) -> None:
    if all_devices or raw_refresh is None:
        _revoke_all_sessions(db, user_id)
        db.commit()
        return
    session = db.scalar(
        select(AuthSession).where(
            AuthSession.refresh_token_hash == hash_token(raw_refresh),
            AuthSession.user_id == user_id,
        )
    )
    if session is not None and session.revoked_at is None:
        session.revoked_at = now_utc()
    db.commit()


def forgot_password(db: Session, email: str) -> None:
    user = _get_by_email(db, email)
    if user is None or not user.is_active or user.auth_provider == "google":
        return  # im lang: khong tiet lo email co ton tai hay khong
    raw = _create_one_time_token(
        db, user, PASSWORD_RESET, timedelta(minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES)
    )
    email_service.send_password_reset_email(user.email, raw)


def reset_password(db: Session, token: str, new_password: str) -> None:
    user = _consume_one_time_token(db, token, PASSWORD_RESET)
    user.password_hash = hash_password(new_password)
    if user.auth_provider == "google":
        user.auth_provider = "password"
    # Doi mat khau -> dang xuat tat ca thiet bi.
    _revoke_all_sessions(db, user.id)
    db.commit()

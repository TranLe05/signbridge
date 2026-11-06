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
from app.services.google_auth import GoogleIdentity
from sqlalchemy.exc import IntegrityError
from app.services.entitlements import pro_status
from app.services.organizations import entitlement_for

# EMAIL_VERIFICATION = "email_verification"
PASSWORD_RESET = "password_reset"


# helpers
def to_summary(user, db: Session = None) -> UserSummary:
    # Nếu có db thì dùng entitlement_for, ngược lại fallback cơ bản
    is_pro = False
    pro_source = None
    if db:
        ent = entitlement_for(db, user)
        is_pro = ent["isPro"]
        # Xác định pro_source dựa trên ưu tiên (paid -> organization -> reward)
        if ent["paid"]["status"] == "active":
            pro_source = "paid"
        elif ent["organization"]["status"] == "active":
            pro_source = "organization"
        elif ent["reward"]["status"] == "active":
            pro_source = "reward"

    return UserSummary(
        id=str(user.id),
        email=user.email,
        display_name=user.display_name,
        auth_provider=user.auth_provider,
        email_verified=user.is_email_verified,
        preferred_region=user.preferred_region,
        user_mode=user.user_mode,
        role=user.role,
        reward_pro_until=user.reward_pro_until,
        paid_pro_until=user.paid_pro_until,
        is_pro=is_pro,
        pro_source=pro_source,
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
        select(UserToken)
        .where(UserToken.token_hash == hash_token(raw), UserToken.purpose == purpose)
        .with_for_update()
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
        # Tạm thời không bắt xác thực email (đã báo Leader). Muốn bật lại thì đặt None ở đây.
        email_verified_at=now_utc(),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:  # 2 request đăng ký cùng email chạy song song
        db.rollback()
        raise ConflictError(
            "This email is already registered",
            details={"code": ErrorCode.EMAIL_ALREADY_REGISTERED},
        )
    return to_summary(user)


def login(db: Session, email: str, password: str, user_agent: str | None, ip: str | None) -> TokenPair:
    user = _get_by_email(db, email)
    stored = user.password_hash if user and user.password_hash else _DUMMY_HASH
    password_ok = verify_password(password, stored)  # luôn tốn thời gian như nhau
    if user is None or user.password_hash is None or not password_ok:
        raise UnauthorizedError("Invalid email or password", code=ErrorCode.INVALID_CREDENTIALS)
    if not user.is_active:
        raise AppError(403, ErrorCode.ACCOUNT_DISABLED, "Account is disabled")
    return _issue_session(db, user, user_agent, ip)


def refresh(db: Session, raw_refresh: str, user_agent: str | None, ip: str | None) -> TokenPair:
    session = db.scalar(
        select(AuthSession)
        .where(AuthSession.refresh_token_hash == hash_token(raw_refresh))
        .with_for_update()
    )
    if session is None:
        raise UnauthorizedError("Refresh token is invalid", code=ErrorCode.INVALID_TOKEN)

    if session.revoked_at is not None:
        _revoke_all_sessions(db, session.user_id)
        db.commit()
        raise UnauthorizedError("Refresh token was already used", code=ErrorCode.TOKEN_REVOKED)

    if as_utc(session.expires_at) <= now_utc():
        raise UnauthorizedError("Refresh token has expired", code=ErrorCode.TOKEN_EXPIRED)

    user = db.get(User, session.user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("Account is not available", code=ErrorCode.UNAUTHORIZED)

    session.revoked_at = now_utc()                    # revoke TRƯỚC
    return _issue_session(db, user, user_agent, ip)   

_DUMMY_HASH = hash_password("signbridge-dummy-password")   # tính một lần lúc import module




def login_with_google(
    db: Session, identity: GoogleIdentity, user_agent: str | None, ip: str | None
) -> TokenPair:
    user = db.scalar(select(User).where(User.google_sub == identity.sub))

    if user is None:
        by_email = _get_by_email(db, identity.email)
        if by_email is not None:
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
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            user = db.scalar(select(User).where(User.google_sub == identity.sub))
            if user is None:
                raise ConflictError(
                    "An account with this email already exists. Sign in with your password to link Google.",
                    details={"code": ErrorCode.ACCOUNT_EXISTS_WITH_PASSWORD, "email": identity.email},
                )

    if not user.is_active:
        raise AppError(403, ErrorCode.ACCOUNT_DISABLED, "Account is disabled")
    if user.email_verified_at is None:
        user.email_verified_at = now_utc()
    return _issue_session(db, user, user_agent, ip)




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



def forgot_password(db: Session, email: str) -> tuple[str, str] | None:
    user = _get_by_email(db, email)
    if user is None or not user.is_active or user.auth_provider == "google":
        return None
    raw = _create_one_time_token(
        db, user, PASSWORD_RESET, timedelta(minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES)
    )
    return user.email, raw

def reset_password(db: Session, token: str, new_password: str) -> None:
    user = _consume_one_time_token(db, token, PASSWORD_RESET)
    user.password_hash = hash_password(new_password)
    if user.auth_provider == "google":
        user.auth_provider = "password"
    _revoke_all_sessions(db, user.id)
    db.commit()
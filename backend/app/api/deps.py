import uuid

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import ErrorCode, UnauthorizedError
from app.core.security import as_utc, decode_access_token, now_utc
from app.db.database import get_db
from app.models.user import AuthSession, User
from app.core.errors import AppError, ErrorCode
from app.services.entitlements import pro_status

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        raise UnauthorizedError("Missing authorization header")

    payload = decode_access_token(credentials.credentials)
    if payload is None:
        raise UnauthorizedError("Access token is invalid or expired", code=ErrorCode.TOKEN_EXPIRED)

    try:
        user_id = uuid.UUID(payload["sub"])
        session_id = uuid.UUID(payload["sid"])
    except (KeyError, ValueError) as exc:
        raise UnauthorizedError("Access token payload is malformed") from exc

    # Access token van phai gan voi session chua bi revoke -> logout co hieu luc ngay.
    session = db.scalar(
        select(AuthSession).where(AuthSession.id == session_id, AuthSession.user_id == user_id)
    )
    if session is None or session.revoked_at is not None or as_utc(session.expires_at) <= now_utc():
        raise UnauthorizedError("Session is no longer valid", code=ErrorCode.TOKEN_REVOKED)

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("Account is not available")
    return user


def client_info(request: Request) -> tuple[str | None, str | None]:
    ip = request.client.host if request.client else None
    return request.headers.get("User-Agent"), ip


def get_current_qa(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "qa":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to perform this action. Role QA is required."
        )
    return current_user



def require_pro_status(current_user: User = Depends(get_current_user)) -> User:
    status = pro_status(current_user.paid_pro_until, current_user.reward_pro_until)
    if not status["isPro"]:
        raise AppError(403, ErrorCode.FORBIDDEN, "This feature requires a Pro plan. Please upgrade.")
    return current_user
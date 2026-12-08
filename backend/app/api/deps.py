import uuid

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError, ErrorCode, NotFoundError, UnauthorizedError
from app.core.security import as_utc, decode_access_token, now_utc
from app.db.database import get_db
from app.models.organization import Organization, OrganizationMember
from app.models.user import AuthSession, User
from app.services.access import raise_paywall
from app.services.organizations import entitlement_for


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
            detail="You do not have permission to perform this action. Role QA is required.",
        )
    return current_user


def require_pro_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    if not entitlement_for(db, current_user)["isPro"]:
        raise_paywall(db, "pro_feature")
    return current_user


def get_current_admin(current_user: User = Depends(get_current_user)) -> User:
    """Chi dung cho admin he thong (User.role == 'admin'), khong dung cho admin cong ty."""
    if current_user.role != "admin":
        raise AppError(403, ErrorCode.FORBIDDEN, "Requires admin role")
    return current_user


def get_active_org_membership(
    org_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrganizationMember:
    org = db.get(Organization, org_id)
    if org is None:
        raise NotFoundError("Organization not found")

    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == org_id,
            OrganizationMember.user_id == current_user.id,
            OrganizationMember.status == "active",
        )
    )
    if member is None:
        raise AppError(403, ErrorCode.FORBIDDEN, "You are not an active member of this organization")
    return member


def require_org_owner(
    membership: OrganizationMember = Depends(get_active_org_membership),
) -> OrganizationMember:
    """Admin cong ty (owner active trong to chuc)."""
    if membership.role != "owner":
        raise AppError(403, ErrorCode.FORBIDDEN, "Requires organization owner role")
    return membership
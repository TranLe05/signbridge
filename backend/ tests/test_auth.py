from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select

from app.models.user import User
from app.services import auth_service
from app.services.google_auth import GoogleIdentity

def token_from_email(body: str) -> str:
    return body.split("token=")[1].split()[0].strip()

REGISTER = "/api/v1/auth/register"
LOGIN = "/api/v1/auth/login"


def _register(client, sent_emails, email="duy@example.com", password="Signbridge123"):
    r = client.post(REGISTER, json={"email": email, "password": password, "displayName": "Duy"})
    assert r.status_code == 201, r.text
    return r


def _verify(client, sent_emails):
    token = token_from_email(sent_emails[-1][2])
    r = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert r.status_code == 200, r.text
    return r


def _registered_and_verified(client, sent_emails, email="duy@example.com", password="Signbridge123"):
    _register(client, sent_emails, email, password)
    _verify(client, sent_emails)
    r = client.post(LOGIN, json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["data"]


# register
def test_register_returns_camel_case_envelope_and_sends_email(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    r = _register(client, sent_emails)
    body = r.json()
    assert body["data"]["user"]["emailVerified"] is False
    assert body["data"]["user"]["authProvider"] == "password"
    assert "passwordHash" not in body["data"]["user"]
    assert body["meta"]["requestId"]
    assert len(sent_emails) == 1


def test_register_duplicate_email_returns_409(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    _register(client, sent_emails)
    r = client.post(REGISTER, json={"email": "duy@example.com", "password": "Signbridge123"})
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "CONFLICT"


def test_register_weak_password_returns_422(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    r = client.post(REGISTER, json={"email": "a@example.com", "password": "12345678"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


# verify
def test_verify_email_then_login(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    data = _registered_and_verified(client, sent_emails)
    assert data["tokenType"] == "Bearer"
    assert data["user"]["emailVerified"] is True
    assert data["expiresIn"] > 0


def test_verify_token_cannot_be_reused(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    _register(client, sent_emails)
    token = token_from_email(sent_emails[-1][2])
    assert client.post("/api/v1/auth/verify-email", json={"token": token}).status_code == 200
    second = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert second.status_code == 400
    assert second.json()["error"]["code"] == "INVALID_TOKEN"


def test_login_blocked_until_email_verified(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    _register(client, sent_emails)
    r = client.post(LOGIN, json={"email": "duy@example.com", "password": "Signbridge123"})
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"


def test_resend_verification_is_silent_for_unknown_email(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    r = client.post("/api/v1/auth/resend-verification", json={"email": "nobody@example.com"})
    assert r.status_code == 200
    assert sent_emails == []


# login
def test_login_wrong_password_returns_401(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    _register(client, sent_emails)
    _verify(client, sent_emails)
    r = client.post(LOGIN, json={"email": "duy@example.com", "password": "WrongPass123"})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_login_unknown_email_gives_same_error_as_wrong_password(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    r = client.post(LOGIN, json={"email": "ghost@example.com", "password": "Signbridge123"})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "INVALID_CREDENTIALS"


# me
def test_me_requires_token(client: TestClient):
    assert client.get("/api/v1/auth/me").status_code == 401


def test_me_rejects_garbage_token(client: TestClient):
    r = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert r.status_code == 401


def test_me_returns_current_user(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    data = _registered_and_verified(client, sent_emails)
    r = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {data['accessToken']}"})
    assert r.status_code == 200
    assert r.json()["data"]["user"]["email"] == "duy@example.com"


# refresh
def test_refresh_rotates_token(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    data = _registered_and_verified(client, sent_emails)
    r = client.post("/api/v1/auth/refresh", json={"refreshToken": data["refreshToken"]})
    assert r.status_code == 200
    new = r.json()["data"]
    assert new["refreshToken"] != data["refreshToken"]


def test_reused_refresh_token_revokes_every_session(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    data = _registered_and_verified(client, sent_emails)
    first = data["refreshToken"]
    second = client.post("/api/v1/auth/refresh", json={"refreshToken": first}).json()["data"]

    replay = client.post("/api/v1/auth/refresh", json={"refreshToken": first})
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "TOKEN_REVOKED"

    # Session hop le cung bi cat vi nghi token bi danh cap.
    after = client.post("/api/v1/auth/refresh", json={"refreshToken": second["refreshToken"]})
    assert after.status_code == 401


def test_refresh_with_unknown_token_returns_401(client: TestClient):
    r = client.post("/api/v1/auth/refresh", json={"refreshToken": "khong-ton-tai"})
    assert r.status_code == 401


# logout
def test_logout_invalidates_access_token_immediately(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    data = _registered_and_verified(client, sent_emails)
    headers = {"Authorization": f"Bearer {data['accessToken']}"}
    assert client.post("/api/v1/auth/logout", json={"refreshToken": data["refreshToken"]}, headers=headers).status_code == 200
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refreshToken": data["refreshToken"]}).status_code == 401


# forgot / reset password
def test_forgot_password_is_silent_for_unknown_email(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    r = client.post("/api/v1/auth/forgot-password", json={"email": "ghost@example.com"})
    assert r.status_code == 200
    assert sent_emails == []


def test_reset_password_changes_credentials_and_kills_sessions(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    data = _registered_and_verified(client, sent_emails)
    client.post("/api/v1/auth/forgot-password", json={"email": "duy@example.com"})
    token = token_from_email(sent_emails[-1][2])

    r = client.post("/api/v1/auth/reset-password", json={"token": token, "newPassword": "NewPass456"})
    assert r.status_code == 200

    old_headers = {"Authorization": f"Bearer {data['accessToken']}"}
    assert client.get("/api/v1/auth/me", headers=old_headers).status_code == 401
    assert client.post(LOGIN, json={"email": "duy@example.com", "password": "Signbridge123"}).status_code == 401
    assert client.post(LOGIN, json={"email": "duy@example.com", "password": "NewPass456"}).status_code == 200


# google
def test_google_login_creates_account_identified_by_sub(client: TestClient, db: auth_service.Session):
    identity = GoogleIdentity(
        sub="google-sub-1", email="gg@example.com", email_verified=True, name="GG", picture=None
    )
    pair = auth_service.login_with_google(db, identity, "pytest", "127.0.0.1")
    assert pair.user.auth_provider == "google"
    assert pair.user.email_verified is True

    user = db.scalar(select(User).where(User.google_sub == "google-sub-1"))
    assert user is not None and user.password_hash is None

    # Email doi ben Google nhung sub giu nguyen -> van la cung tai khoan, khong tao moi
    same = auth_service.login_with_google(
        db,
        GoogleIdentity(sub="google-sub-1", email="doi@example.com", email_verified=True, name=None, picture=None),
        None,
        None,
    )
    assert same.user.id == pair.user.id


def test_google_does_not_silent_merge_existing_password_account(client: TestClient, db: auth_service.Session, sent_emails: list[tuple[str, str, str]]):
    _registered_and_verified(client, sent_emails, email="duy@example.com")
    identity = GoogleIdentity(
        sub="google-sub-2", email="duy@example.com", email_verified=True, name=None, picture=None
    )
    with pytest.raises(Exception) as exc:
        auth_service.login_with_google(db, identity, None, None)
    assert getattr(exc.value, "status_code", None) == 409
    assert exc.value.details["code"] == "ACCOUNT_EXISTS_WITH_PASSWORD"


def test_register_rejected_when_email_belongs_to_google_account(client: TestClient, db: auth_service.Session):
    auth_service.login_with_google(
        db,
        GoogleIdentity(sub="google-sub-3", email="gonly@example.com", email_verified=True, name=None, picture=None),
        None,
        None,
    )
    r = client.post(REGISTER, json={"email": "gonly@example.com", "password": "Signbridge123"})
    assert r.status_code == 409
    assert r.json()["error"]["details"]["code"] == "ACCOUNT_EXISTS_WITH_GOOGLE"


# rate limit
def test_login_rate_limit_returns_429(client: TestClient):
    payload = {"email": "spam@example.com", "password": "Whatever123"}
    codes = {client.post(LOGIN, json=payload).status_code for _ in range(12)}
    assert 429 in codes

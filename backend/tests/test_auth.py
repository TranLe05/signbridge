from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select

from app.models.user import User
from app.services import auth_service
from app.services.google_auth import GoogleIdentity
from app.models.user import AuthSession

# Chỉ dùng cho luồng Quên mật khẩu
def token_from_email(body: str) -> str:
    return body.split("token=")[1].split()[0].strip()

REGISTER = "/api/v1/auth/register"
LOGIN = "/api/v1/auth/login"


def _register(client, email="duy@example.com", password="Signbridge123"):
    r = client.post(REGISTER, json={"email": email, "password": password, "displayName": "Duy"})
    assert r.status_code == 201, r.text
    return r

def _registered_and_verified(client, email="duy@example.com", password="Signbridge123"):
    _register(client, email, password)
    # Không gọi hàm verify nữa, có thể login trực tiếp
    r = client.post(LOGIN, json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["data"]


# register
def test_register_returns_camel_case_envelope(client: TestClient):
    r = _register(client)
    body = r.json()
    assert body["data"]["user"]["emailVerified"] is True
    assert body["data"]["user"]["authProvider"] == "password"
    assert "passwordHash" not in body["data"]["user"]
    assert body["meta"]["requestId"]


def test_register_duplicate_email_returns_409(client: TestClient):
    _register(client)
    r = client.post(REGISTER, json={"email": "duy@example.com", "password": "Signbridge123"})
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "CONFLICT"


def test_register_weak_password_returns_422(client: TestClient):
    r = client.post(REGISTER, json={"email": "a@example.com", "password": "12345678"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"



# login
def test_login_wrong_password_returns_401(client: TestClient):
    _register(client)
    r = client.post(LOGIN, json={"email": "duy@example.com", "password": "WrongPass123"})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_login_unknown_email_gives_same_error_as_wrong_password(client: TestClient):
    r = client.post(LOGIN, json={"email": "ghost@example.com", "password": "Signbridge123"})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "INVALID_CREDENTIALS"


# me
def test_me_requires_token(client: TestClient):
    assert client.get("/api/v1/auth/me").status_code == 401


def test_me_rejects_garbage_token(client: TestClient):
    r = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert r.status_code == 401


def test_me_returns_current_user(client: TestClient):
    data = _registered_and_verified(client)
    r = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {data['accessToken']}"})
    assert r.status_code == 200
    assert r.json()["data"]["user"]["email"] == "duy@example.com"


# refresh
def test_refresh_rotates_token(client: TestClient):
    data = _registered_and_verified(client)
    r = client.post("/api/v1/auth/refresh", json={"refreshToken": data["refreshToken"]})
    assert r.status_code == 200
    new = r.json()["data"]
    assert new["refreshToken"] != data["refreshToken"]


def test_reused_refresh_token_revokes_every_session(client: TestClient):
    data = _registered_and_verified(client)
    first = data["refreshToken"]
    second = client.post("/api/v1/auth/refresh", json={"refreshToken": first}).json()["data"]

    replay = client.post("/api/v1/auth/refresh", json={"refreshToken": first})
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "TOKEN_REVOKED"

    after = client.post("/api/v1/auth/refresh", json={"refreshToken": second["refreshToken"]})
    assert after.status_code == 401


def test_refresh_with_unknown_token_returns_401(client: TestClient):
    r = client.post("/api/v1/auth/refresh", json={"refreshToken": "khong-ton-tai"})
    assert r.status_code == 401


# logout
def test_logout_invalidates_access_token_immediately(client: TestClient):
    data = _registered_and_verified(client)
    headers = {"Authorization": f"Bearer {data['accessToken']}"}
    assert client.post("/api/v1/auth/logout", json={"refreshToken": data["refreshToken"]}, headers=headers).status_code == 200
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refreshToken": data["refreshToken"]}).status_code == 401


# forgot / reset password (Vẫn giữ sent_emails ở đây)
def test_forgot_password_is_silent_for_unknown_email(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    r = client.post("/api/v1/auth/forgot-password", json={"email": "ghost@example.com"})
    assert r.status_code == 200
    assert sent_emails == []


def test_reset_password_changes_credentials_and_kills_sessions(client: TestClient, sent_emails: list[tuple[str, str, str]]):
    data = _registered_and_verified(client)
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

    same = auth_service.login_with_google(
        db,
        GoogleIdentity(sub="google-sub-1", email="doi@example.com", email_verified=True, name=None, picture=None),
        None,
        None,
    )
    assert same.user.id == pair.user.id


def test_google_does_not_silent_merge_existing_password_account(client: TestClient, db: auth_service.Session):
    _registered_and_verified(client, email="duy@example.com")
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


def test_register_does_not_require_email_verification(client: TestClient):
    r = _register(client)
    assert r.json()["data"]["verificationRequired"] is False
    login = client.post(LOGIN, json={"email": "duy@example.com", "password": "Signbridge123"})
    assert login.status_code == 200



def test_password_reset_email_contains_link(sent_emails):
    from app.services import email_service
    email_service.send_password_reset_email("a@example.com", "tok123")
    to, subject, body = sent_emails[0]
    assert to == "a@example.com" and "/reset-password?token=tok123" in body


def test_forgot_password_survives_smtp_failure(client: TestClient, monkeypatch):
    _register(client)

    def boom(*args, **kwargs):
        raise RuntimeError("smtp down")

    monkeypatch.setattr("app.services.email_service._send", boom)
    r = client.post("/api/v1/auth/forgot-password", json={"email": "duy@example.com"})
    assert r.status_code == 200   # lỗi gửi mail không được làm hỏng request


def test_reset_token_is_single_use(client: TestClient, sent_emails):
    _registered_and_verified(client)
    client.post("/api/v1/auth/forgot-password", json={"email": "duy@example.com"})
    token = token_from_email(sent_emails[-1][2])
    reset = "/api/v1/auth/reset-password"
    assert client.post(reset, json={"token": token, "newPassword": "NewPass456"}).status_code == 200
    again = client.post(reset, json={"token": token, "newPassword": "Other789ab"})
    assert again.status_code == 400   # 3 lệnh gọi dùng đúng hạn mức limit_email (3 lần/5 phút)


def test_rate_limit_ignores_spoofed_forwarded_for(client: TestClient):
    payload = {"email": "spam@example.com", "password": "Whatever123"}
    codes = {
        client.post(LOGIN, json=payload, headers={"X-Forwarded-For": f"10.0.0.{i}"}).status_code
        for i in range(12)
    }
    assert 429 in codes   # đổi header mỗi lần không được lách giới hạn


def test_session_ip_is_not_taken_from_spoofable_header(client: TestClient, db):
    _register(client)
    client.post(LOGIN, json={"email": "duy@example.com", "password": "Signbridge123"},
                headers={"X-Forwarded-For": "6.6.6.6"})
    ips = {s.ip_address for s in db.scalars(select(AuthSession))}
    assert "6.6.6.6" not in ips
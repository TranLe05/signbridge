import os
import tempfile


#    Assign directly (do not use setdefault), otherwise variables from .env will override.
_TEST_DB = os.path.join(tempfile.gettempdir(), "signbridge_test.db").replace("\\", "/")
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{_TEST_DB}"
os.environ["ENV"] = "local"
os.environ["JWT_SECRET"] = "test-secret-do-not-use-in-prod"
os.environ["CORS_ORIGINS"] = "http://localhost:5173"
os.environ["GOOGLE_CLIENT_IDS"] = "test-web-client-id.apps.googleusercontent.com"
os.environ["USAGE_API_FLUSH_EVERY"] = "0"
os.environ["LOG_FORMAT"] = "text"
os.environ["BCRYPT_ROUNDS"] = "4"
os.environ["RATE_LIMIT_ENABLED"] = "true"
os.environ["ACCESS_TOKEN_EXPIRE_MINUTES"] = "30"

from sqlalchemy.engine import make_url

_url = make_url(os.environ["DATABASE_URL"])
if _url.get_backend_name() != "sqlite" and not (_url.database or "").endswith("_test"):
    raise RuntimeError(f"Refusing to run tests on database '{_url.database}': name must end with '_test'")

# Only after that, import app and helper modules (since helpers import app.core.config)
import uuid
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.rate_limit import reset_rate_limits
from app.db.database import SessionLocal, engine
from app.main import app
from app.models import Base
from app.models.catalog import Sign, SignCategory
from app.models.contribution import Contribution
from app.models.user import User
from tests.helpers import grant_required_in_db


@pytest.fixture(scope="session", autouse=True)
def _schema():
    assert engine.url.get_backend_name() == "sqlite" or (engine.url.database or "").endswith("_test"), \
        f"Refusing to drop tables on database {engine.url.database}"
    
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture(autouse=True)
def _clean_tables():
    reset_rate_limits()
    with SessionLocal() as db:
        for table in reversed(Base.metadata.sorted_tables):
            db.execute(table.delete())
        db.commit()
    yield


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


@pytest.fixture
def sent_emails(monkeypatch) -> list[tuple[str, str, str]]:
    captured: list[tuple[str, str, str]] = []

    def _fake_send(to: str, subject: str, body: str) -> None:
        captured.append((to, subject, body))

    monkeypatch.setattr("app.services.email_service._send", _fake_send)
    return captured


PASSWORD = "Signbridge123"

@pytest.fixture
def make_user(client, db):
    def _make(role: str = "user"):
        email = f"{uuid.uuid4().hex[:8]}@example.com"
        r = client.post("/api/v1/auth/register", json={"email": email, "password": PASSWORD})
        assert r.status_code == 201, r.text
        user = db.scalar(select(User).where(User.email == email))
        if role != "user":
            user.role = role
            db.commit()
        login = client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
        assert login.status_code == 200, login.text
        token = login.json()["data"]["accessToken"]
        return user, {"Authorization": f"Bearer {token}"}
    return _make


@pytest.fixture
def make_sign(db):
    def _make():
        cat = SignCategory(slug=f"c-{uuid.uuid4().hex[:6]}", name="c")
        db.add(cat)
        db.commit()
        sign = Sign(key=f"k-{uuid.uuid4().hex[:6]}", word="w", gloss="G", category_id=cat.id)
        db.add(sign)
        db.commit()
        return sign
    return _make


@pytest.fixture
def make_contrib(db):
    def _make(user, sign, status="uploaded"):
        c = Contribution(user_id=user.id, sign_id=sign.id, status=status)
        db.add(c)
        db.commit()
        if status != "draft":                         
            grant_required_in_db(db, c)              
        return c
    return _make
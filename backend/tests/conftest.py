import os
import tempfile

import pytest

os.environ.setdefault("ENV", "local")
os.environ.setdefault("JWT_SECRET", "test-secret-do-not-use-in-prod")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.gettempdir()}/signbridge_test.db")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:5173")
os.environ.setdefault("GOOGLE_CLIENT_IDS", "test-web-client-id.apps.googleusercontent.com")
os.environ.setdefault("USAGE_API_FLUSH_EVERY", "0")
os.environ.setdefault("LOG_FORMAT", "text")
os.environ.setdefault("BCRYPT_ROUNDS", "4")


from sqlalchemy.engine import make_url

_url = make_url(os.environ["DATABASE_URL"])
if _url.get_backend_name() != "sqlite" and "test" not in (_url.database or ""):
    raise RuntimeError(
        f"Refusing to run tests on DB '{_url.database}': tests will wipe all data. "
        "Use SQLite or a DB with 'test' in its name."
    )


from fastapi.testclient import TestClient



from app.core.rate_limit import reset_rate_limits  
from app.db.database import SessionLocal, engine 
from app.main import app 
from app.models import Base  

import uuid

from sqlalchemy import select

from app.models.catalog import Sign, SignCategory
from app.models.contribution import Contribution
from app.models.user import User


@pytest.fixture(scope="session", autouse=True)
def _schema():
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
    def _make(user, sign, status: str = "uploaded"):
        c = Contribution(user_id=user.id, sign_id=sign.id, status=status)
        db.add(c)
        db.commit()
        return c
    return _make
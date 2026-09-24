import os
import tempfile

import pytest

os.environ.setdefault("ENV", "local")
os.environ.setdefault("JWT_SECRET", "test-secret-do-not-use-in-prod")
os.environ.setdefault("DATABASE_URL", f"sqlite:///{tempfile.gettempdir()}/signbridge_test.db")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:5173")
os.environ.setdefault("GOOGLE_CLIENT_IDS", "test-web-client-id.apps.googleusercontent.com")

from fastapi.testclient import TestClient  

from app.core.rate_limit import reset_rate_limits  
from app.db.database import SessionLocal, engine 
from app.main import app 
from app.models import Base  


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
    """Bat email thay vi gui that; test lay token tu day."""
    captured: list[tuple[str, str, str]] = []

    def _fake_send(to: str, subject: str, body: str) -> None:
        captured.append((to, subject, body))

    monkeypatch.setattr("app.services.email_service._send", _fake_send)
    return captured



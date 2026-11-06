import argparse
import os
from datetime import datetime, timezone
from getpass import getpass
from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy import select, text
from sqlalchemy.engine import make_url


ACCOUNTS = (
    ("staging.user@signbridge.id.vn", "TEST - User", "user"),
    ("staging.qa@signbridge.id.vn", "TEST - QA", "qa"),
)


def read_password(email: str) -> str:
    print(f"Set password for: {email}")
    password = getpass("Password (hidden): ")
    confirmation = getpass("Confirm password (hidden): ")

    if password != confirmation:
        raise SystemExit("STOP: passwords do not match.")

    if len(password) < 12 or len(password.encode("utf-8")) > 72:
        raise SystemExit(
            "STOP: password must have at least 12 characters "
            "and at most 72 UTF-8 bytes."
        )

    return password


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Create staging test users without overwriting accounts."
    )
    parser.add_argument("--expected-database", required=True)
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[2]
    config = dotenv_values(root / ".env")

    if config.get("ENV") != "staging":
        raise SystemExit("STOP: ENV must be staging.")

    database_url = config.get("DATABASE_URL") or ""

    if make_url(database_url).database != args.expected_database:
        raise SystemExit("STOP: DATABASE_URL does not match expected DB.")

    # Set configuration before importing application modules.
    os.environ.update({
        key: value
        for key, value in config.items()
        if value is not None
    })

    from app.core.security import hash_password
    from app.db.database import SessionLocal, engine
    from app.models.user import User

    results = []

    try:
        with engine.connect() as connection:
            actual = connection.scalar(text("SELECT current_database()"))

        if actual != args.expected_database:
            raise SystemExit("STOP: connected to an unexpected database.")

        print("SEED_TARGET:", actual)

        with SessionLocal() as db:
            try:
                for email, display_name, role in ACCOUNTS:
                    existing = db.scalar(
                        select(User).where(User.email == email)
                    )

                    if existing is not None:
                        if (
                            existing.role != role
                            or existing.auth_provider != "password"
                            or not existing.is_active
                            or existing.email_verified_at is None
                            or not existing.password_hash
                        ):
                            raise SystemExit(
                                f"STOP: existing account needs review: {email}"
                            )

                        results.append(("UNCHANGED", email, role))
                        continue

                    password = read_password(email)

                    db.add(User(
                        email=email,
                        password_hash=hash_password(password),
                        display_name=display_name,
                        auth_provider="password",
                        is_active=True,
                        role=role,
                        preferred_region="south",
                        email_verified_at=datetime.now(timezone.utc),
                    ))
                    del password
                    db.flush()
                    results.append(("CREATED", email, role))

                db.commit()
            except BaseException:
                db.rollback()
                raise

        for status, email, role in results:
            print(f"{status}: {email} | role={role}")

        print("STAGING_TEST_USERS_OK")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
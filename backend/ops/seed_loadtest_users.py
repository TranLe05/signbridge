"""python -m ops.seed_loadtest_users 500  (staging or local only)"""
import sys
from sqlalchemy import select
from app.core.config import settings
from app.core.security import hash_password
from app.db.database import SessionLocal
from app.models.user import User

def main(n: int) -> None:
    if settings.ENV == "production":
        sys.exit("Cannot run in production environment")
    pw_hash = hash_password("Loadtest12345")
    with SessionLocal() as db:
        for i in range(1, n + 1):
            email = f"loadtest{i:04d}@example.com"
            if db.scalar(select(User.id).where(User.email == email)) is None:
                db.add(User(email=email, password_hash=pw_hash,
                            display_name=f"LT {i}", auth_provider="password"))
        db.commit()
    print(f"Successfully seeded {n} accounts")

if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 500)
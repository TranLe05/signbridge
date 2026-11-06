"""python -m ops.config_check"""
import sys

from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import text

from app.core.config import settings
from app.db.database import engine


def main() -> int:
    errors: list[str] = []
    warnings: list[str] = []
    live = settings.ENV in ("staging", "production")

    def need(cond: bool, msg: str) -> None:
        if not cond:
            errors.append(msg)

    def want(cond: bool, msg: str) -> None:
        if not cond:
            warnings.append(msg)

    need(not (live and engine.url.get_backend_name() == "sqlite"), "DB is SQLite in a live environment")
    need(len(settings.JWT_SECRET) >= 32, "JWT_SECRET is shorter than 32 characters")
    need(bool(settings.cors_origins), "CORS_ORIGINS is empty")
    need(settings.LOG_REDACT or not live, "LOG_REDACT is disabled")
    need(settings.RATE_LIMIT_ENABLED or not live, "RATE_LIMIT_ENABLED is disabled")
    need(settings.BCRYPT_ROUNDS >= 10 or not live, "BCRYPT_ROUNDS < 10")
    need(settings.PRESIGN_TTL_SECONDS <= 900, "PRESIGN_TTL_SECONDS exceeds 15 minutes")
    need(not settings.COMMERCIAL_ELIGIBILITY_ENABLED, "COMMERCIAL_ELIGIBILITY_ENABLED is enabled (BR-04 not frozen yet)")
    
    if live:
        need(bool(settings.S3_ACCESS_KEY and settings.S3_SECRET_KEY), "Missing S3_ACCESS_KEY/S3_SECRET_KEY")
        need(bool(settings.S3_ENDPOINT_URL or settings.S3_PUBLIC_ENDPOINT_URL), "S3 endpoint is not configured")
        need(settings.FRONTEND_BASE_URL.startswith("https://"), "FRONTEND_BASE_URL is not https")

    want(not settings.ALLOWED_USER_MODES, "ALLOWED_USER_MODES is set: ensure BR-02 is finalized")
    want(bool(settings.SMTP_HOST), "SMTP_HOST is empty: forgot password emails will fail")
    want(settings.RAW_RETENTION_DAYS == 0, "RAW_RETENTION_DAYS > 0: confirm with Leader (affects frozen datasets)")
    want(settings.POLICY_VERSION != "v1", "POLICY_VERSION is still the default 'v1'")
    want(not live or bool(settings.AVATAR_GLB_KEY), "AVATAR_GLB_KEY is empty: /config will not return the avatar")
    want(not live or bool(settings.ASSET_PUBLIC_BASE_URL), "ASSET_PUBLIC_BASE_URL is empty: assets will use time-limited presigned URLs (cannot be cached on CDN)")

    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            current = set(MigrationContext.configure(conn).get_current_heads())
        heads = ScriptDirectory.from_config(Config("alembic.ini")).get_heads()
        need(len(heads) == 1, f"Alembic has {len(heads)} heads: {heads}")
        need(current == set(heads), f"DB at {sorted(current)}, code at {heads}: run alembic upgrade head")
    except Exception as exc:
        errors.append(f"Failed to check DB/Alembic: {type(exc).__name__}")

    print(f"ENV={settings.ENV}")
    for w in warnings:
        print(f"[WARNING] {w}")
    for e in errors:
        print(f"[ERROR] {e}")
    print("OK" if not errors else f"{len(errors)} error(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
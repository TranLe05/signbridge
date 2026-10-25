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

    need(not (live and engine.url.get_backend_name() == "sqlite"), "DB đang là SQLite trên môi trường thật")
    need(len(settings.JWT_SECRET) >= 32, "JWT_SECRET ngắn hơn 32 ký tự")
    need(bool(settings.cors_origins), "CORS_ORIGINS trống")
    need(settings.LOG_REDACT or not live, "LOG_REDACT đang tắt")
    need(settings.RATE_LIMIT_ENABLED or not live, "RATE_LIMIT_ENABLED đang tắt")
    need(settings.BCRYPT_ROUNDS >= 10 or not live, "BCRYPT_ROUNDS < 10")
    need(settings.PRESIGN_TTL_SECONDS <= 900, "PRESIGN_TTL_SECONDS vượt 15 phút")
    need(not settings.COMMERCIAL_ELIGIBILITY_ENABLED, "COMMERCIAL_ELIGIBILITY_ENABLED đang bật (BR-04 chưa freeze)")
    if live:
        need(bool(settings.S3_ACCESS_KEY and settings.S3_SECRET_KEY), "Thiếu S3_ACCESS_KEY/S3_SECRET_KEY")
        need(bool(settings.S3_ENDPOINT_URL or settings.S3_PUBLIC_ENDPOINT_URL), "Chưa cấu hình endpoint S3")
        need(settings.FRONTEND_BASE_URL.startswith("https://"), "FRONTEND_BASE_URL không phải https")

    want(not settings.ALLOWED_USER_MODES, "ALLOWED_USER_MODES đã có giá trị: đảm bảo BR-02 đã chốt")
    want(bool(settings.SMTP_HOST), "SMTP_HOST trống: quên mật khẩu sẽ không gửi được mail")
    want(settings.RAW_RETENTION_DAYS == 0, "RAW_RETENTION_DAYS > 0: xác nhận với Leader (ảnh hưởng dataset đã freeze)")
    want(settings.POLICY_VERSION != "v1", "POLICY_VERSION vẫn là giá trị mặc định 'v1'")

    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            current = set(MigrationContext.configure(conn).get_current_heads())
        heads = ScriptDirectory.from_config(Config("alembic.ini")).get_heads()
        need(len(heads) == 1, f"Alembic có {len(heads)} head: {heads}")
        need(current == set(heads), f"DB ở {sorted(current)}, code ở {heads}: chạy alembic upgrade head")
    except Exception as exc:
        errors.append(f"Không kiểm tra được DB/Alembic: {type(exc).__name__}")

    print(f"ENV={settings.ENV}")
    for w in warnings:
        print(f"[CẢNH BÁO] {w}")
    for e in errors:
        print(f"[LỖI] {e}")
    print("OK" if not errors else f"{len(errors)} lỗi")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
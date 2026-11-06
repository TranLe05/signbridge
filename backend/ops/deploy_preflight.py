"""Read-only release gate. Never logs secrets or changes payment configuration."""
import argparse
import sys
from urllib.parse import urlsplit


def https_url(value):
    try:
        url = urlsplit(value)
        return url.scheme == 'https' and bool(url.hostname) and url.hostname not in ('localhost', '127.0.0.1') and not (url.username or url.password)
    except (TypeError, ValueError):
        return False


def configuration_errors(config):
    errors = []
    if len(config.JWT_SECRET.strip()) < 32 or any(marker in config.JWT_SECRET.lower() for marker in ('test-secret', 'change-me', 'changeme')):
        errors.append('JWT_SECRET must be a private random value of at least 32 characters')
    if config.BCRYPT_ROUNDS < 10: errors.append('BCRYPT_ROUNDS must be >= 10 for public deployment')
    if not config.LOG_REDACT: errors.append('LOG_REDACT must be enabled')
    if not config.cors_origins or not all(https_url(origin) for origin in config.cors_origins):
        errors.append('CORS_ORIGINS must contain explicit HTTPS frontend origins')
    if not https_url(config.FRONTEND_BASE_URL): errors.append('FRONTEND_BASE_URL must be the HTTPS frontend URL')
    if not config.google_client_ids: errors.append('GOOGLE_CLIENT_IDS is required for Google login')
    if not all(str(value).strip() for value in (config.S3_BUCKET, config.S3_ACCESS_KEY, config.S3_SECRET_KEY)):
        errors.append('Private S3 bucket and credentials are required for video uploads')
    if config.S3_PUBLIC_ENDPOINT_URL or config.S3_ENDPOINT_URL:
        if not https_url(config.S3_PUBLIC_ENDPOINT_URL or config.S3_ENDPOINT_URL):
            errors.append('Browser-facing storage endpoint must use HTTPS')
    if not config.SMTP_HOST.strip(): errors.append('SMTP_HOST is required for the password reset email flow')
    if config.SMTP_USER and not config.SMTP_PASSWORD: errors.append('SMTP_PASSWORD is missing for the configured SMTP_USER')
    # Check even in ENV=staging, because this app also exposes checkout there.
    if not config.VNPAY_TMN_CODE.strip() or not config.VNPAY_HASH_SECRET.strip():
        errors.append('Payment owner must configure non-empty VNPAY_TMN_CODE and VNPAY_HASH_SECRET before cutover')
    if not https_url(config.VNPAY_RETURN_URL): errors.append('VNPAY_RETURN_URL must use the HTTPS frontend')
    if config.ENV == 'production' and 'sandbox.' in config.VNPAY_PAYMENT_URL:
        errors.append('Payment owner must choose the production VNPAY endpoint for ENV=production')
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database', action='store_true', help='Also verify connectivity and the current Alembic head')
    parser.add_argument('--worker-model', help='Also verify CPU worker imports and a local Holistic model')
    args = parser.parse_args()
    try:
        from app.core.config import settings
    except Exception:
        print('STOP: invalid environment configuration; inspect the local .env without sharing its values')
        return 1
    errors = configuration_errors(settings)
    if args.database:
        try:
            from sqlalchemy import text
            from app.db.database import engine
            from alembic.config import Config
            from alembic.script import ScriptDirectory
            from pathlib import Path
            root = Path(__file__).resolve().parents[1]
            cfg = Config(str(root / 'alembic.ini')); cfg.set_main_option('script_location', str(root / 'alembic'))
            head = ScriptDirectory.from_config(cfg).get_current_head()
            with engine.connect() as connection:
                current = connection.execute(text('SELECT version_num FROM alembic_version')).scalars().all()
            if current != [head]: errors.append('Database migrations are not at this release head; back up and migrate before cutover')
        except Exception:
            errors.append('Database connectivity/schema check failed; no database changes were made')
    if args.worker_model:
        try:
            from pathlib import Path
            from mediapipe.tasks.python.vision import HolisticLandmarker, HolisticLandmarkerOptions
            from mediapipe.tasks.python import BaseOptions
            options = HolisticLandmarkerOptions(base_options=BaseOptions(model_asset_path=str(Path(args.worker_model).resolve())))
            with HolisticLandmarker.create_from_options(options):
                pass
        except Exception:
            errors.append('CPU worker/model check failed; install worker requirements and OS libraries in its separate environment')
    for error in errors: print('STOP: ' + error)
    if errors: return 1
    print('PREFLIGHT OK: configuration' + (' and database head' if args.database else '') + '; no secrets printed or settings changed')
    return 0


if __name__ == '__main__': sys.exit(main())

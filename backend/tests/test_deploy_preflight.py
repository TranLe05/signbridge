from types import SimpleNamespace
from ops.deploy_preflight import configuration_errors


def config(**changes):
    values = dict(JWT_SECRET='x'*48, BCRYPT_ROUNDS=12, LOG_REDACT=True,
        cors_origins=['https://app.example.test'], FRONTEND_BASE_URL='https://app.example.test',
        google_client_ids=['web-client'], S3_BUCKET='private', S3_ACCESS_KEY='key', S3_SECRET_KEY='secret',
        S3_PUBLIC_ENDPOINT_URL='https://files.example.test', S3_ENDPOINT_URL='http://minio:9000',
        SMTP_HOST='smtp.example.test', SMTP_USER='', SMTP_PASSWORD='',
        VNPAY_TMN_CODE='merchant', VNPAY_HASH_SECRET='provider-secret',
        VNPAY_RETURN_URL='https://app.example.test/payment-result', ENV='staging',
        VNPAY_PAYMENT_URL='https://sandbox.vnpayment.vn/paymentv2/vpcpay.html')
    return SimpleNamespace(**(values | changes))


def test_public_staging_cannot_bypass_empty_payment_secret_gate():
    errors = configuration_errors(config(VNPAY_HASH_SECRET=''))
    assert any('Payment owner' in error for error in errors)
    assert all('provider-secret' not in error for error in errors)


def test_valid_public_configuration_and_explicit_production_payment_endpoint():
    assert configuration_errors(config()) == []
    assert any('production VNPAY' in error for error in configuration_errors(config(ENV='production')))

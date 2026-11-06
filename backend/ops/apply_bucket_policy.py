import argparse
import json
import sys

from app.core.config import settings


def build():
    cors = {"CORSRules": [{
        "AllowedOrigins": settings.cors_origins,
        "AllowedHeaders": ["Content-Type"],
        "ExposeHeaders": ["ETag"],
        "MaxAgeSeconds": 3000,
        "AllowedMethods": ["PUT", "GET", "HEAD"],
    }]}
    rules = [{
        "ID": "abort-incomplete-multipart", "Status": "Enabled", "Filter": {"Prefix": ""},
        "AbortIncompleteMultipartUpload": {"DaysAfterInitiation": 1},
    }]
    if settings.RAW_RETENTION_DAYS > 0:
        rules.append({"ID": "expire-raw", "Status": "Enabled", "Filter": {"Prefix": "raw/"},
                      "Expiration": {"Days": settings.RAW_RETENTION_DAYS}})
    return cors, {"Rules": rules}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    if not settings.cors_origins:
        print("CORS_ORIGINS đang trống, bucket sẽ chặn upload từ trình duyệt.")
        return 1
    cors, lifecycle = build()
    print(json.dumps({"bucket": settings.S3_BUCKET, "cors": cors, "lifecycle": lifecycle}, indent=2))
    if not args.apply:
        return 0

    from botocore.exceptions import ClientError
    from app.services.storage_service import _client

    s3 = _client()
    s3.put_bucket_cors(Bucket=settings.S3_BUCKET, CORSConfiguration=cors)
    s3.put_bucket_lifecycle_configuration(Bucket=settings.S3_BUCKET, LifecycleConfiguration=lifecycle)
    try:
        s3.put_public_access_block(Bucket=settings.S3_BUCKET, PublicAccessBlockConfiguration={
            "BlockPublicAcls": True, "IgnorePublicAcls": True,
            "BlockPublicPolicy": True, "RestrictPublicBuckets": True})
    except ClientError as exc:  # R2/MinIO không hỗ trợ thao tác này; bucket mặc định đã private
        print(f"Bỏ qua public access block: {exc}")
    print("Đã áp dụng.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
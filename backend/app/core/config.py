from functools import lru_cache
from typing import List, Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    ENV: Literal["local", "staging", "production"] = "local"
    API_V1_PREFIX: str = "/api/v1"
    PROJECT_NAME: str = "SignBridge Backend"
    APP_VERSION: str = "0.1.0"

    DATABASE_URL: str

    JWT_SECRET: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14
    BCRYPT_ROUNDS: int = Field(default=12, ge=4, le=15)

    CORS_ORIGINS: str = ""
    # CORS_ORIGINS="http://localhost:5173","http://localhost:3000"

    SKELETON_VERSION: str = "v1"
    MAPPER_VERSION: str = "v1"
    SUPPORTED_REGIONS: str = "north,south"

    GOOGLE_CLIENT_IDS: str = ""
    GOOGLE_JWKS_URI: str = "https://www.googleapis.com/oauth2/v3/certs"
    GOOGLE_ISSUERS: str = "https://accounts.google.com,accounts.google.com"

    # SMTP: chỉ phục vụ quên / đặt lại mật khẩu
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_STARTTLS: bool = True
    EMAIL_FROM: str = "support@signbridge.id.vn"
    FRONTEND_BASE_URL: str = "http://localhost:5173"
    PASSWORD_RESET_EXPIRE_MINUTES: int = 30

    RATE_LIMIT_ENABLED: bool = True

    # BR-02 chưa chốt -> để trống = PATCH /me chưa cho đặt userMode
    ALLOWED_USER_MODES: str = ""

    # BR-04
    COMMERCIAL_ELIGIBILITY_ENABLED: bool = False
    POLICY_VERSION: str = "v1"

    # BR-01 
    POINTS_PER_ACCEPTED: int = Field(default=10, gt=0)
    REDEEM_COST: int = Field(default=50, gt=0)
    REWARD_PRO_DAYS: int = Field(default=30, gt=0)
    MAX_ACCEPTED_PER_PILOT: int = Field(default=5, ge=0)

    # Object storage (S3-compatible)
    S3_ENDPOINT_URL: str = ""              # server -> storage (vd http://minio:9000)
    S3_PUBLIC_ENDPOINT_URL: str = ""       # trình duyệt -> storage; trống = dùng S3_ENDPOINT_URL
    S3_BUCKET: str = "signbridge"
    S3_ACCESS_KEY: str = ""
    S3_SECRET_KEY: str = ""
    S3_REGION: str = "auto"
    PRESIGN_TTL_SECONDS: int = Field(default=600, ge=60, le=900)
    MAX_UPLOAD_BYTES: int = 100 * 1024 * 1024
    RAW_RETENTION_DAYS: int = 0            # 0 = chưa tự xóa raw (chờ Leader chốt)

    # Logging / usage
    LOG_LEVEL: str = "INFO"
    LOG_FORMAT: Literal["json", "text"] = "json"
    LOG_REDACT: bool = True
    USAGE_API_FLUSH_EVERY: int = 100       # 0 = tắt đếm request API

    # Asset động tác (pose JSON) và avatar
    ASSET_PUBLIC_BASE_URL: str = ""          # CDN/bucket công khai CHỈ chứa motions/ và avatars/. Trống = URL ký có hạn
    ASSET_URL_TTL_SECONDS: int = Field(default=3600, ge=60, le=86400)
    AVATAR_GLB_KEY: str = ""                 # vd avatars/harry/v1/harry.glb
    AVATAR_VERSION: str = ""


    VNPAY_TMN_CODE: str = ""
    VNPAY_HASH_SECRET: str = ""
    VNPAY_PAYMENT_URL: str = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html"
    VNPAY_RETURN_URL: str = "http://localhost:5173/payment-result"


    DB_POOL_SIZE: int = Field(default=10, ge=1)
    DB_MAX_OVERFLOW: int = Field(default=10, ge=0)
    DB_POOL_TIMEOUT: int = Field(default=10, ge=1)


    # Gói cá nhân & B2B: giá là giả định thử nghiệm 
    PRO_PRICE_VND: int = Field(default=79_000, gt=0)
    PRO_DAYS: int = Field(default=30, gt=0)
    B2B_PILOT_PRICE_VND: int = Field(default=1_490_000, gt=0)
    B2B_PILOT_DAYS: int = Field(default=30, gt=0)
    B2B_PILOT_SEATS: int = Field(default=25, gt=0)
    B2B_ANNUAL_PRICE_VND: int = Field(default=24_000_000, gt=0)  # chỉ để tham chiếu/hiển thị


    FREE_LEARNING_CATEGORIES: str = (
        "bang-chu-cai,so-dem,giao-tiep-co-ban,hoat-dong-hang-ngay,"
        "nha-gia-dinh,nguy-hiem,cong-nghe"
    )

    @property
    def free_learning_categories(self) -> List[str]:
        return self._csv(self.FREE_LEARNING_CATEGORIES)


    @staticmethod
    def _csv(value: str) -> List[str]:
        return [item.strip() for item in value.split(",") if item.strip()]

    @property
    def google_client_ids(self) -> List[str]:
        return self._csv(self.GOOGLE_CLIENT_IDS)

    @property
    def google_issuers(self) -> List[str]:
        return self._csv(self.GOOGLE_ISSUERS)

    @property
    def cors_origins(self) -> List[str]:
        return self._csv(self.CORS_ORIGINS)

    @property
    def supported_regions(self) -> List[str]:
        return self._csv(self.SUPPORTED_REGIONS)

    @property
    def is_production(self) -> bool:
        return self.ENV == "production"

    @property
    def allowed_user_modes(self) -> List[str]:
        return self._csv(self.ALLOWED_USER_MODES)

    @model_validator(mode="after")
    def _production_guard(self):
        if self.ENV == "production":
            if len(self.JWT_SECRET) < 32 or "test-secret" in self.JWT_SECRET:
                raise ValueError("JWT_SECRET must be a random string of at least 32 chars in production")
            if not self.cors_origins:
                raise ValueError("CORS_ORIGINS must be set in production")
            if not (self.S3_ACCESS_KEY and self.S3_SECRET_KEY):
                raise ValueError("S3_ACCESS_KEY / S3_SECRET_KEY must be set in production")
            if not self.LOG_REDACT:
                raise ValueError("LOG_REDACT must be true in production")
            if self.BCRYPT_ROUNDS < 10:
                raise ValueError("BCRYPT_ROUNDS must be at least 10 in production")
            if "*" in self.cors_origins:
                raise ValueError("CORS_ORIGINS must not contain '*' in production")
            if not (self.VNPAY_TMN_CODE and self.VNPAY_HASH_SECRET):
                raise ValueError("VNPAY_TMN_CODE / VNPAY_HASH_SECRET must be set in production")
            if "localhost" in self.VNPAY_RETURN_URL:
                raise ValueError("VNPAY_RETURN_URL must not point to localhost in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
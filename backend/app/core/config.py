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

    # Khai bao dang chuoi CSV
    CORS_ORIGINS: str = ""

    # Metadata tra ve trong GET /config
    SKELETON_VERSION: str = "v1"
    MAPPER_VERSION: str = "v1"
    SUPPORTED_REGIONS: str = "north,south"

    # Google Sign-In
    GOOGLE_CLIENT_IDS: str = ""
    GOOGLE_JWKS_URI: str = "https://www.googleapis.com/oauth2/v3/certs"
    GOOGLE_ISSUERS: str = "https://accounts.google.com,accounts.google.com"

    # Email / SMTP
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_STARTTLS: bool = True
    EMAIL_FROM: str = "support@signbridge.id.vn"
    FRONTEND_BASE_URL: str = "http://localhost:5173"
    EMAIL_VERIFICATION_EXPIRE_HOURS: int = 24
    PASSWORD_RESET_EXPIRE_MINUTES: int = 30
    REQUIRE_EMAIL_VERIFIED_TO_LOGIN: bool = False

    # Rate limit
    RATE_LIMIT_ENABLED: bool = True

    # BR-02 chua chot -> de trong = PATCH /me chua cho dat userMode
    ALLOWED_USER_MODES: str = ""

    # --- BR-04: policy / commercial ---
    COMMERCIAL_ELIGIBILITY_ENABLED: bool = False
    POLICY_VERSION: str = "v1"

    # --- BR-01: Reward / Point Ledger (chua freeze -> doi qua .env, khong sua code) ---
    POINTS_PER_ACCEPTED: int = Field(default=10, gt=0)
    REDEEM_COST: int = Field(default=50, gt=0)
    REWARD_PRO_DAYS: int = Field(default=30, gt=0)
    MAX_ACCEPTED_PER_PILOT: int = Field(default=5, ge=0)

    # --- Object storage (S3-compatible: MinIO / R2 / S3) ---
    S3_ENDPOINT_URL: str = ""            # MinIO local: http://localhost:9000
    S3_BUCKET: str = "signbridge"
    S3_ACCESS_KEY: str = ""
    S3_SECRET_KEY: str = ""
    S3_REGION: str = "auto"
    S3_PUBLIC_ENDPOINT_URL: str = ""   # URL mà TRÌNH DUYỆT truy cập được; để trống = dùng S3_ENDPOINT_URL
    PRESIGN_TTL_SECONDS: int = Field(default=600, ge=60, le=900)   # 1-15 phut
    MAX_UPLOAD_BYTES: int = 100 * 1024 * 1024

    LOG_LEVEL: str = "INFO"
    LOG_FORMAT: Literal["json", "text"] = "json"
    LOG_REDACT: bool = True            # chỉ tắt ở máy local để đọc link reset-password trong log
    RAW_RETENTION_DAYS: int = 0        # 0 = không tự xóa raw (chờ Leader chốt retention)
    USAGE_API_FLUSH_EVERY: int = 100   # 0 = tắt đếm request API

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
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()

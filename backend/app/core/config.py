from functools import lru_cache
from typing import List, Literal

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

    # Metadata tra ve trong GET /config - FE dung de doi chieu version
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
    COMMERCIAL_ELIGIBILITY_ENABLED: bool = False

    # Rate limit 
    RATE_LIMIT_ENABLED: bool = True

    # BR-02 chua chot gia tri userMode -> KHONG hard-code. De trong = PATCH /me chua cho dat userMode.
    ALLOWED_USER_MODES: str = ""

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


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
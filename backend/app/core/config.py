from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(BACKEND_ENV_FILE, Path.home() / ".config/ai-nexus/db.env"),
        extra="ignore",
        hide_input_in_errors=True,
    )

    database_url: SecretStr | None = None
    postgres_host: str = "127.0.0.1"
    postgres_port: int = 5433
    postgres_db: str = "ai_nexus"
    postgres_user: str = "ai_nexus"
    postgres_password: SecretStr | None = None
    jwt_secret: SecretStr = Field(min_length=32)
    jwt_issuer: str = "ai-nexus"
    refresh_cookie_secure: bool = True
    provider_encryption_key: SecretStr | None = None
    redis_url: SecretStr = SecretStr("redis://127.0.0.1:6379/0")
    gateway_requests_per_minute: int = Field(default=0, ge=0)
    cors_origins: list[str] = ["http://localhost:5173"]

    @model_validator(mode="after")
    def require_database_credentials(self) -> "Settings":
        if self.database_url is None and self.postgres_password is None:
            raise ValueError("Set DATABASE_URL or POSTGRES_PASSWORD")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()

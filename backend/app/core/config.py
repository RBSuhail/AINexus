from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL, make_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", Path.home() / ".config/ai-nexus/db.env"), extra="ignore"
    )

    database_url: str | None = None
    postgres_host: str = "127.0.0.1"
    postgres_port: int = 5433
    postgres_db: str = "ai_nexus"
    postgres_user: str = "ai_nexus"
    postgres_password: SecretStr | None = None
    jwt_secret: str = Field(min_length=32)
    jwt_issuer: str = "ai-nexus"
    cors_origins: list[str] = ["http://localhost:5173"]

    @model_validator(mode="after")
    def require_database_credentials(self) -> "Settings":
        if self.database_url is None and self.postgres_password is None:
            raise ValueError("Set DATABASE_URL or POSTGRES_PASSWORD")
        return self

    def async_database_url(self) -> URL:
        if self.database_url is not None:
            url = make_url(self.database_url)
            if url.drivername != "postgresql+asyncpg":
                raise ValueError("DATABASE_URL must use postgresql+asyncpg")
            return url
        assert self.postgres_password is not None
        return URL.create(
            "postgresql+asyncpg",
            username=self.postgres_user,
            password=self.postgres_password.get_secret_value(),
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()

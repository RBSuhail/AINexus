from sqlalchemy.engine import URL, make_url

from app.core.config import Settings


def async_database_url(settings: Settings) -> URL:
    if settings.database_url is not None:
        url = make_url(settings.database_url.get_secret_value())
        if url.drivername != "postgresql+asyncpg":
            raise ValueError("DATABASE_URL must use postgresql+asyncpg")
        return url
    assert settings.postgres_password is not None
    return URL.create(
        "postgresql+asyncpg",
        username=settings.postgres_user,
        password=settings.postgres_password.get_secret_value(),
        host=settings.postgres_host,
        port=settings.postgres_port,
        database=settings.postgres_db,
    )

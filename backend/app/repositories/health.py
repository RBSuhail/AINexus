from asyncpg import PostgresError  # type: ignore[import-untyped]
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.repositories.errors import DatabaseUnavailable


class HealthRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def check_connection(self) -> None:
        try:
            await self._session.execute(text("SELECT 1"))
        except (SQLAlchemyError, PostgresError, OSError) as exc:
            raise DatabaseUnavailable from exc

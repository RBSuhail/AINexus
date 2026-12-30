from app.core.errors import Unavailable
from app.repositories.errors import DatabaseUnavailable
from app.repositories.health import HealthRepository


class HealthService:
    def __init__(self, database: HealthRepository) -> None:
        self._database = database

    async def check_readiness(self) -> None:
        try:
            await self._database.check_connection()
        except DatabaseUnavailable as exc:
            raise Unavailable("Database unavailable") from exc

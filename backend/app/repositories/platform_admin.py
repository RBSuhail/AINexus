from uuid import UUID

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.models.platform_admin import PLATFORM_ADMIN_SLOT, PlatformAdmin


class PlatformAdminRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def current_user_id(self) -> UUID | None:
        row = await self._session.get(PlatformAdmin, PLATFORM_ADMIN_SLOT)
        return row.user_id if row is not None else None

    async def claim(self, user_id: UUID) -> bool:
        statement = (
            insert(PlatformAdmin)
            .values(slot=PLATFORM_ADMIN_SLOT, user_id=user_id)
            .on_conflict_do_nothing(index_elements=[col(PlatformAdmin.slot)])
            .returning(col(PlatformAdmin.user_id))
        )
        return await self._session.scalar(statement) is not None

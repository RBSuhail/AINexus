from typing import cast
from uuid import UUID, uuid4

from sqlalchemy import insert, literal, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.core.roles import Role
from app.models.organization import Membership, Organization
from app.models.platform_admin import PLATFORM_ADMIN_SLOT, PlatformAdmin
from app.utils.time import utcnow


class PlatformOrganizationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    @staticmethod
    def _authorized(user_id: UUID):
        return (
            select(col(PlatformAdmin.user_id))
            .where(
                col(PlatformAdmin.slot) == PLATFORM_ADMIN_SLOT,
                col(PlatformAdmin.user_id) == user_id,
            )
            .exists()
        )

    @staticmethod
    def _has_owner(organization_id):
        return (
            select(col(Membership.id))
            .where(
                col(Membership.organization_id) == organization_id,
                col(Membership.role) == Role.OWNER,
            )
            .exists()
        )

    async def add(self, user_id: UUID, name: str) -> Organization | None:
        values = select(literal(uuid4()), literal(name), literal(utcnow()), literal(True)).where(
            self._authorized(user_id)
        )
        return await self._session.scalar(
            insert(Organization)
            .from_select(["id", "name", "created_at", "platform_provisioned"], values)
            .returning(Organization)
        )

    async def list(self, user_id: UUID) -> list[tuple[Organization, bool]]:
        result = await self._session.execute(
            select(Organization, self._has_owner(col(Organization.id)))
            .where(col(Organization.platform_provisioned).is_(True), self._authorized(user_id))
            .order_by(col(Organization.created_at).desc(), col(Organization.id))
        )
        return cast(list[tuple[Organization, bool]], result.all())

    async def lock(self, organization_id: UUID, user_id: UUID) -> Organization | None:
        return await self._session.scalar(
            select(Organization)
            .where(
                col(Organization.id) == organization_id,
                col(Organization.platform_provisioned).is_(True),
                self._authorized(user_id),
            )
            .with_for_update()
        )

    async def has_owner(self, organization_id: UUID) -> bool:
        return bool(await self._session.scalar(select(self._has_owner(organization_id))))

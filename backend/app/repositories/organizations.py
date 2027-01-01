from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from sqlmodel import col

from app.core.roles import INVITERS, Role
from app.models.organization import Membership, Organization
from app.models.platform_admin import PLATFORM_ADMIN_SLOT, PlatformAdmin
from app.models.user import User


class OrganizationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def find_membership(
        self,
        organization_id: UUID,
        user_id: UUID,
        *,
        lock: bool = False,
    ) -> Membership | None:
        query = select(Membership).where(
            col(Membership.organization_id) == organization_id,
            col(Membership.user_id) == user_id,
        )
        if lock:
            query = query.with_for_update(read=True)
        return await self._session.scalar(query)

    async def list_organizations(
        self,
        user_id: UUID,
    ) -> list[tuple[Organization, str]]:
        result = await self._session.execute(
            select(Organization, col(Membership.role))
            .join(Membership, col(Membership.organization_id) == col(Organization.id))
            .where(col(Membership.user_id) == user_id)
            .order_by(col(Organization.name), col(Organization.id))
        )
        return [(organization, role) for organization, role in result]

    async def list_members(
        self, organization_id: UUID, user_id: UUID
    ) -> list[tuple[UUID, str, Role]]:
        caller = aliased(Membership)
        accessible = select(col(caller.organization_id)).where(
            col(caller.organization_id) == organization_id,
            col(caller.user_id) == user_id,
            col(caller.role).in_(INVITERS),
        )
        platform_admin = (
            select(col(PlatformAdmin.user_id))
            .where(
                col(PlatformAdmin.slot) == PLATFORM_ADMIN_SLOT,
                col(PlatformAdmin.user_id) == col(User.id),
            )
            .exists()
        )
        result = await self._session.execute(
            select(col(User.id), col(User.email), col(Membership.role))
            .join(Membership, col(Membership.user_id) == col(User.id))
            .where(col(Membership.organization_id).in_(accessible), ~platform_admin)
            .order_by(col(User.email), col(User.id))
        )
        return [(member_id, email, Role(role)) for member_id, email, role in result]

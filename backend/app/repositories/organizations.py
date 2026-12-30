from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.core.roles import Role
from app.models.organization import Membership, Organization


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

    async def add_organization(self, user_id: UUID, name: str, role: Role) -> Organization:
        organization = Organization(name=name)
        self._session.add(organization)
        await self._session.flush()
        self._session.add(Membership(organization_id=organization.id, user_id=user_id, role=role))
        return organization

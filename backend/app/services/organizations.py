from uuid import UUID

from app.core.errors import Forbidden, NotFound
from app.core.roles import Role
from app.database.transaction import Transaction
from app.models.organization import Membership, Organization
from app.repositories.organizations import OrganizationRepository


class OrganizationService:
    def __init__(self, organizations: OrganizationRepository, transaction: Transaction) -> None:
        self._organizations = organizations
        self._transaction = transaction

    async def require_membership(
        self,
        organization_id: UUID,
        user_id: UUID,
        *,
        allowed_roles: frozenset[Role] | None = None,
    ) -> Membership:
        membership = await self._organizations.find_membership(
            organization_id,
            user_id,
            lock=allowed_roles is not None,
        )
        if membership is None:
            raise NotFound("Organization not found")
        if allowed_roles is not None and Role(membership.role) not in allowed_roles:
            raise Forbidden("Insufficient permission")
        return membership

    async def create_organization(self, user_id: UUID, name: str) -> tuple[Organization, Role]:
        role = Role.OWNER
        organization = await self._organizations.add_organization(user_id, name, role)
        await self._transaction.commit()
        return organization, role

    async def list_organizations(self, user_id: UUID) -> list[tuple[Organization, str]]:
        return await self._organizations.list_organizations(user_id)

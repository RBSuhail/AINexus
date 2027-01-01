from uuid import UUID

from app.core.errors import Forbidden, NotFound
from app.core.roles import INVITERS, Role
from app.database.transaction import Transaction
from app.models.organization import Membership, Organization
from app.repositories.organizations import OrganizationRepository
from app.repositories.platform_admin import PlatformAdminRepository


class OrganizationService:
    def __init__(
        self,
        organizations: OrganizationRepository,
        transaction: Transaction,
        platform_admins: PlatformAdminRepository,
    ) -> None:
        self._organizations = organizations
        self._transaction = transaction
        self._platform_admins = platform_admins

    async def require_membership(
        self,
        organization_id: UUID,
        user_id: UUID,
        *,
        allowed_roles: frozenset[Role] | None = None,
    ) -> Membership:
        if await self.is_platform_admin(user_id):
            raise Forbidden("The platform admin has no organization membership permissions")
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

    async def is_platform_admin(self, user_id: UUID) -> bool:
        return await self._platform_admins.current_user_id() == user_id

    async def list_organizations(self, user_id: UUID) -> list[tuple[Organization, str]]:
        return await self._organizations.list_organizations(user_id)

    async def list_members(
        self, organization_id: UUID, user_id: UUID
    ) -> list[tuple[UUID, str, Role]]:
        await self.require_membership(organization_id, user_id, allowed_roles=INVITERS)
        return await self._organizations.list_members(organization_id, user_id)

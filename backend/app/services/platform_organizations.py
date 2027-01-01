from datetime import datetime, timedelta
from uuid import UUID

from app.core.errors import Conflict, Forbidden, NotFound
from app.database.transaction import Transaction
from app.models.organization import Organization
from app.repositories.invitations import InvitationRepository
from app.repositories.platform_admin import PlatformAdminRepository
from app.repositories.platform_organizations import PlatformOrganizationRepository
from app.utils.security import new_opaque_token
from app.utils.time import utcnow


class PlatformOrganizationService:
    def __init__(
        self,
        organizations: PlatformOrganizationRepository,
        invitations: InvitationRepository,
        admins: PlatformAdminRepository,
        transaction: Transaction,
    ) -> None:
        self._organizations = organizations
        self._invitations = invitations
        self._admins = admins
        self._transaction = transaction

    async def _require_admin(self, user_id: UUID) -> None:
        if await self._admins.current_user_id() != user_id:
            raise Forbidden("Only the platform admin can set up organizations")

    async def list(self, user_id: UUID) -> list[tuple[Organization, bool]]:
        await self._require_admin(user_id)
        return await self._organizations.list(user_id)

    async def create(self, user_id: UUID, name: str) -> Organization:
        await self._require_admin(user_id)
        organization = await self._organizations.add(user_id, name)
        if organization is None:
            raise Forbidden("Only the platform admin can set up organizations")
        await self._transaction.commit()
        return organization

    async def invite_owner(
        self, organization_id: UUID, user_id: UUID, admin_email: str, email: str
    ) -> tuple[str, datetime]:
        await self._require_admin(user_id)
        if admin_email.lower() == email.lower():
            raise Conflict("Invite a separate account to own the organization")
        organization = await self._organizations.lock(organization_id, user_id)
        if organization is None:
            raise NotFound("Organization not found")
        if await self._organizations.has_owner(organization.id):
            raise Conflict("This organization already has an owner")
        code, digest = new_opaque_token()
        expiry = utcnow() + timedelta(days=7)
        inserted = await self._invitations.add_owner_invitation(
            organization.id, user_id, digest=digest, email=email.lower(), expires_at=expiry
        )
        if not inserted:
            raise Forbidden("You cannot issue an owner invitation for this organization")
        # Only the most recent code can assign the initial owner.
        organization.owner_invitation_digest = digest
        await self._transaction.commit()
        return code, expiry

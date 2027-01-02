from datetime import datetime, timedelta
from uuid import UUID

from app.core.errors import Conflict, Forbidden, NotFound
from app.core.roles import INVITERS, InvitationRole, Role
from app.database.transaction import Transaction
from app.models.invitation import Invitation
from app.models.organization import Organization
from app.repositories.invitations import InvitationRepository
from app.services.organizations import OrganizationService
from app.utils.security import new_opaque_token, token_digest
from app.utils.time import utcnow


class InvitationService:
    def __init__(
        self,
        invitations: InvitationRepository,
        organizations: OrganizationService,
        transaction: Transaction,
    ) -> None:
        self._invitations = invitations
        self._organizations = organizations
        self._transaction = transaction

    async def list_pending(self, organization_id: UUID, user_id: UUID) -> list[Invitation]:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=INVITERS
        )
        return await self._invitations.list_pending(organization_id, user_id, utcnow())

    async def revoke_pending(
        self, organization_id: UUID, user_id: UUID, invitation_id: UUID
    ) -> None:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=INVITERS
        )
        if not await self._invitations.revoke_pending(
            organization_id, user_id, invitation_id, utcnow()
        ):
            raise NotFound("Pending invitation not found")
        await self._transaction.commit()

    async def create_invitation(
        self,
        organization_id: UUID,
        user_id: UUID,
        email: str,
        role: InvitationRole,
    ) -> tuple[str, datetime]:
        member = await self._organizations.require_membership(
            organization_id,
            user_id,
            allowed_roles=INVITERS,
        )
        if role == Role.ADMIN and member.role != Role.OWNER:
            raise Forbidden("Only owners can invite admins")
        if role == Role.OWNER:
            raise Forbidden("Owner invitations are issued during platform setup")

        code, digest = new_opaque_token()
        expiry = utcnow() + timedelta(days=7)
        inserted = await self._invitations.add_invitation(
            organization_id,
            user_id,
            digest=digest,
            email=email.lower(),
            role=role,
            expires_at=expiry,
        )
        if not inserted:
            raise Forbidden("Insufficient permission")
        await self._transaction.commit()
        return code, expiry

    async def accept_invitation(
        self,
        user_id: UUID,
        email: str,
        code: str,
    ) -> tuple[Organization, Role]:
        digest = token_digest(code)
        invitation = await self._invitations.lock_invitation(digest, email)
        now = utcnow()
        if invitation is None or invitation.accepted_at is not None or invitation.expires_at <= now:
            raise NotFound("Invitation is unavailable")

        if invitation.role == Role.OWNER:
            organization = await self._invitations.grant_invited_owner(digest, user_id, now)
            if organization is None:
                raise NotFound("Invitation is unavailable")
        else:
            organization = await self._invitations.add_invited_member(digest, user_id, now)
            if organization is None:
                raise Conflict("Already a member of this organization")

        self._invitations.mark_accepted(invitation, now)
        await self._transaction.commit()
        return organization, Role(invitation.role)

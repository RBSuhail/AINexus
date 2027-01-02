from datetime import datetime
from uuid import UUID

from sqlalchemy import delete, insert, literal, or_, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.core.roles import INVITERS, InvitationRole, Role
from app.models.invitation import Invitation
from app.models.organization import Membership, Organization
from app.models.platform_admin import PLATFORM_ADMIN_SLOT, PlatformAdmin
from app.models.user import User


class InvitationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_pending(
        self, organization_id: UUID, user_id: UUID, now: datetime
    ) -> list[Invitation]:
        permitted = (
            select(col(Membership.id))
            .where(
                col(Membership.organization_id) == organization_id,
                col(Membership.user_id) == user_id,
                col(Membership.role).in_(INVITERS),
            )
            .exists()
        )
        statement = (
            select(Invitation)
            .where(
                col(Invitation.organization_id) == organization_id,
                col(Invitation.role) != Role.OWNER,
                col(Invitation.accepted_at).is_(None),
                col(Invitation.expires_at) > now,
                permitted,
            )
            .order_by(col(Invitation.expires_at).desc(), col(Invitation.digest))
        )
        return list((await self._session.scalars(statement)).all())

    async def revoke_pending(
        self, organization_id: UUID, user_id: UUID, invitation_id: UUID, now: datetime
    ) -> bool:
        permitted = (
            select(col(Membership.id))
            .where(
                col(Membership.organization_id) == col(Invitation.organization_id),
                col(Membership.user_id) == user_id,
                col(Membership.role).in_(INVITERS),
                or_(col(Invitation.role) != Role.ADMIN, col(Membership.role) == Role.OWNER),
            )
            .exists()
        )
        statement = (
            delete(Invitation)
            .where(
                col(Invitation.id) == invitation_id,
                col(Invitation.organization_id) == organization_id,
                col(Invitation.role) != Role.OWNER,
                col(Invitation.accepted_at).is_(None),
                col(Invitation.expires_at) > now,
                permitted,
            )
            .returning(col(Invitation.id))
        )
        return await self._session.scalar(statement) is not None

    async def add_invitation(
        self,
        organization_id: UUID,
        user_id: UUID,
        *,
        digest: str,
        email: str,
        role: InvitationRole,
        expires_at: datetime,
    ) -> bool:
        if role == Role.OWNER:
            return False
        allowed_roles = (Role.OWNER,) if role == Role.ADMIN else INVITERS
        permitted = select(
            col(Membership.organization_id),
            literal(digest),
            literal(email),
            literal(role.value),
            literal(expires_at),
        ).where(
            col(Membership.organization_id) == organization_id,
            col(Membership.user_id) == user_id,
            col(Membership.role).in_(allowed_roles),
        )
        platform_admin = (
            select(col(PlatformAdmin.user_id))
            .where(
                col(PlatformAdmin.slot) == PLATFORM_ADMIN_SLOT,
                col(PlatformAdmin.user_id) == user_id,
            )
            .exists()
        )
        permitted = permitted.where(~platform_admin)
        result = await self._session.scalar(
            insert(Invitation)
            .from_select(
                ["organization_id", "digest", "email", "role", "expires_at"],
                permitted,
            )
            .returning(col(Invitation.digest))
        )
        return result is not None

    async def add_owner_invitation(
        self,
        organization_id: UUID,
        user_id: UUID,
        *,
        digest: str,
        email: str,
        expires_at: datetime,
    ) -> bool:
        admin = (
            select(col(PlatformAdmin.user_id))
            .where(
                col(PlatformAdmin.slot) == PLATFORM_ADMIN_SLOT,
                col(PlatformAdmin.user_id) == user_id,
            )
            .exists()
        )
        owner = (
            select(col(Membership.id))
            .where(
                col(Membership.organization_id) == col(Organization.id),
                col(Membership.role) == Role.OWNER,
            )
            .exists()
        )
        permitted = select(
            col(Organization.id),
            literal(digest),
            literal(email),
            literal(Role.OWNER.value),
            literal(expires_at),
        ).where(
            col(Organization.id) == organization_id,
            col(Organization.platform_provisioned).is_(True),
            admin,
            ~owner,
        )
        return (
            await self._session.scalar(
                insert(Invitation)
                .from_select(
                    ["organization_id", "digest", "email", "role", "expires_at"], permitted
                )
                .returning(col(Invitation.digest))
            )
            is not None
        )

    async def lock_invitation(
        self,
        digest: str,
        email: str,
    ) -> Invitation | None:
        return await self._session.scalar(
            select(Invitation)
            .where(
                col(Invitation.digest) == digest,
                col(Invitation.email) == email,
            )
            .with_for_update()
        )

    async def add_invited_member(
        self,
        digest: str,
        user_id: UUID,
        now: datetime,
    ) -> Organization | None:
        eligible = self._eligible(digest, user_id, now).where(col(Invitation.role) != Role.OWNER)
        statement = (
            pg_insert(Membership)
            .from_select(["organization_id", "user_id", "role"], eligible)
            .on_conflict_do_nothing(
                index_elements=[col(Membership.organization_id), col(Membership.user_id)]
            )
            .returning(col(Membership.organization_id))
        )
        organization_id = await self._session.scalar(statement)
        if organization_id is None:
            return None
        return await self._session.get(Organization, organization_id)

    @staticmethod
    def _eligible(digest: str, user_id: UUID, now: datetime):
        platform_admin = (
            select(col(PlatformAdmin.user_id))
            .where(
                col(PlatformAdmin.slot) == PLATFORM_ADMIN_SLOT,
                col(PlatformAdmin.user_id) == user_id,
            )
            .exists()
        )
        return (
            select(col(Invitation.organization_id), col(User.id), col(Invitation.role))
            .join(User, col(User.email) == col(Invitation.email))
            .where(
                col(Invitation.digest) == digest,
                col(User.id) == user_id,
                col(Invitation.accepted_at).is_(None),
                col(Invitation.expires_at) > now,
                ~platform_admin,
            )
        )

    async def grant_invited_owner(
        self, digest: str, user_id: UUID, now: datetime
    ) -> Organization | None:
        eligible = self._eligible(digest, user_id, now).where(col(Invitation.role) == Role.OWNER)
        organization = await self._session.scalar(
            update(Organization)
            .where(
                col(Organization.id).in_(
                    eligible.with_only_columns(col(Invitation.organization_id))
                ),
                col(Organization.platform_provisioned).is_(True),
                col(Organization.owner_invitation_digest) == digest,
            )
            .values(owner_invitation_digest=None)
            .returning(Organization)
        )
        if organization is None:
            return None
        await self._session.execute(
            pg_insert(Membership)
            .from_select(["organization_id", "user_id", "role"], eligible)
            .on_conflict_do_update(
                index_elements=[col(Membership.organization_id), col(Membership.user_id)],
                set_={"role": Role.OWNER},
            )
        )
        return organization

    def mark_accepted(self, invitation: Invitation, now: datetime) -> None:
        invitation.accepted_at = now

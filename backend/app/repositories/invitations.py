from datetime import datetime
from uuid import UUID

from sqlalchemy import insert, literal, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.core.roles import INVITERS, InvitationRole, Role
from app.models.invitation import Invitation
from app.models.organization import Membership, Organization
from app.models.user import User


class InvitationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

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
        result = await self._session.scalar(
            insert(Invitation)
            .from_select(
                ["organization_id", "digest", "email", "role", "expires_at"],
                permitted,
            )
            .returning(col(Invitation.digest))
        )
        return result is not None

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
        eligible = (
            select(col(Invitation.organization_id), col(User.id), col(Invitation.role))
            .join(User, col(User.email) == col(Invitation.email))
            .where(
                col(Invitation.digest) == digest,
                col(User.id) == user_id,
                col(Invitation.accepted_at).is_(None),
                col(Invitation.expires_at) > now,
            )
        )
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

    def mark_accepted(self, invitation: Invitation, now: datetime) -> None:
        invitation.accepted_at = now

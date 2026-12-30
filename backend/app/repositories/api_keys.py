from datetime import datetime
from uuid import UUID

from sqlalchemy import Select, func, insert, literal, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.core.roles import KEY_MANAGERS
from app.models.api_key import ApiKey
from app.models.organization import Membership
from app.models.project import Project


class ApiKeyRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    @staticmethod
    def _manageable_project(organization_id: UUID, project_id: UUID, user_id: UUID) -> Select[UUID]:
        return (
            select(col(Project.id))
            .join(Membership, col(Membership.organization_id) == col(Project.organization_id))
            .where(
                col(Project.organization_id) == organization_id,
                col(Project.id) == project_id,
                col(Membership.user_id) == user_id,
                col(Membership.role).in_(KEY_MANAGERS),
            )
        )

    async def can_manage(self, organization_id: UUID, project_id: UUID, user_id: UUID) -> bool:
        return (
            await self._session.scalar(
                self._manageable_project(organization_id, project_id, user_id)
            )
            is not None
        )

    async def list_keys(
        self, organization_id: UUID, project_id: UUID, user_id: UUID
    ) -> list[ApiKey]:
        result = await self._session.scalars(
            select(ApiKey)
            .where(
                col(ApiKey.organization_id) == organization_id,
                col(ApiKey.project_id).in_(
                    self._manageable_project(organization_id, project_id, user_id)
                ),
            )
            .order_by(col(ApiKey.created_at).desc(), col(ApiKey.id))
        )
        return list(result)

    async def create_key(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        *,
        name: str,
        prefix: str,
        digest: str,
    ) -> ApiKey | None:
        scoped_values = self._manageable_project(organization_id, project_id, user_id).add_columns(
            literal(organization_id),
            literal(name),
            literal(prefix),
            literal(digest),
        )
        return await self._session.scalar(
            insert(ApiKey)
            .from_select(
                ["project_id", "organization_id", "name", "prefix", "digest"], scoped_values
            )
            .returning(ApiKey)
        )

    async def revoke_key(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        key_id: UUID,
        now: datetime,
    ) -> bool:
        revoked_id = await self._session.scalar(
            update(ApiKey)
            .where(
                col(ApiKey.id) == key_id,
                col(ApiKey.organization_id) == organization_id,
                col(ApiKey.project_id).in_(
                    self._manageable_project(organization_id, project_id, user_id)
                ),
            )
            .values(revoked_at=func.coalesce(col(ApiKey.revoked_at), now))
            .returning(col(ApiKey.id))
        )
        return revoked_id is not None

    async def find_active(self, digest: str) -> ApiKey | None:
        return await self._session.scalar(
            select(ApiKey).where(col(ApiKey.digest) == digest, col(ApiKey.revoked_at).is_(None))
        )

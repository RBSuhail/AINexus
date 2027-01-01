from uuid import UUID, uuid4

from sqlalchemy import Select, Update, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.core.provider_config import GatewayPrincipal
from app.core.roles import KEY_MANAGERS
from app.models.api_key import ApiKey
from app.models.organization import Membership
from app.models.project import Project


class RoutingRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    @staticmethod
    def _manageable(organization_id: UUID, user_id: UUID) -> Select[UUID]:
        return select(col(Membership.organization_id)).where(
            col(Membership.organization_id) == organization_id,
            col(Membership.user_id) == user_id,
            col(Membership.role).in_(KEY_MANAGERS),
        )

    async def get(self, organization_id: UUID, project_id: UUID, user_id: UUID) -> Project | None:
        return await self._session.scalar(
            select(Project).where(
                col(Project.id) == project_id,
                col(Project.organization_id).in_(self._manageable(organization_id, user_id)),
            )
        )

    async def save(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        primary_model: str | None,
        fallback_model: str | None,
    ) -> Project | None:
        return await self._session.scalar(
            self._scoped_update(organization_id, project_id, user_id)
            .values(primary_model=primary_model, fallback_model=fallback_model)
            .returning(Project)
        )

    def _scoped_update(self, organization_id: UUID, project_id: UUID, user_id: UUID) -> Update:
        return update(Project).where(
            col(Project.id) == project_id,
            col(Project.organization_id).in_(self._manageable(organization_id, user_id)),
        )

    async def save_rate_limit(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, limit: int | None
    ) -> Project | None:
        return await self._session.scalar(
            self._scoped_update(organization_id, project_id, user_id)
            .values(requests_per_minute=limit)
            .returning(Project)
        )

    async def save_cache(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, ttl: int | None
    ) -> Project | None:
        return await self._session.scalar(
            self._scoped_update(organization_id, project_id, user_id)
            .values(cache_ttl_seconds=ttl, cache_version=uuid4() if ttl is not None else None)
            .returning(Project)
        )

    async def for_key(self, principal: GatewayPrincipal) -> Project | None:
        return await self._session.scalar(
            select(Project)
            .join(ApiKey, col(ApiKey.project_id) == col(Project.id))
            .where(
                col(Project.id) == principal.project_id,
                col(Project.organization_id) == principal.organization_id,
                col(ApiKey.organization_id) == principal.organization_id,
                col(ApiKey.id) == principal.key_id,
                col(ApiKey.revoked_at).is_(None),
            )
        )

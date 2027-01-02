from uuid import UUID

from app.core.errors import Conflict, NotFound
from app.core.model_catalog import configured_models
from app.core.roles import KEY_MANAGERS
from app.database.transaction import Transaction
from app.models.project import Project
from app.providers.mock import MOCK_MODEL
from app.repositories.provider_configs import ProviderConfigRepository
from app.repositories.routing import RoutingRepository
from app.services.organizations import OrganizationService

AUTO_MODEL = "nexus-auto"


class RoutingService:
    def __init__(
        self,
        routing: RoutingRepository,
        providers: ProviderConfigRepository,
        organizations: OrganizationService,
        transaction: Transaction,
    ) -> None:
        self._routing = routing
        self._providers = providers
        self._organizations = organizations
        self._transaction = transaction

    async def get(self, organization_id: UUID, project_id: UUID, user_id: UUID) -> Project:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=KEY_MANAGERS
        )
        project = await self._routing.get(organization_id, project_id, user_id)
        if project is None:
            raise NotFound("Project not found")
        return project

    async def save(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        primary_model: str | None,
        fallback_model: str | None,
    ) -> Project:
        await self.get(organization_id, project_id, user_id)
        allowed = {MOCK_MODEL}
        allowed.update(
            f"{row.provider}/{model}"
            for row in await self._providers.list_configs(organization_id, user_id)
            if row.enabled
            for model in configured_models(
                row.provider, row.model, row.include_catalog_models, row.selected_models
            )
        )
        if any(
            model is not None and model not in allowed for model in (primary_model, fallback_model)
        ):
            raise Conflict("Select models enabled for this organization")
        project = await self._routing.save(
            organization_id, project_id, user_id, primary_model, fallback_model
        )
        if project is None:
            raise NotFound("Project not found")
        await self._transaction.commit()
        return project

    async def save_rate_limit(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, limit: int | None
    ) -> Project:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=KEY_MANAGERS
        )
        project = await self._routing.save_rate_limit(organization_id, project_id, user_id, limit)
        if project is None:
            raise NotFound("Project not found")
        await self._transaction.commit()
        return project

    async def save_cache(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, ttl: int
    ) -> Project:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=KEY_MANAGERS
        )
        project = await self._routing.save_cache(organization_id, project_id, user_id, ttl or None)
        if project is None:
            raise NotFound("Project not found")
        await self._transaction.commit()
        return project

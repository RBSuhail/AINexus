from secrets import token_urlsafe
from uuid import UUID

from app.core.errors import NotFound, Unauthorized
from app.core.provider_config import GatewayPrincipal
from app.core.roles import KEY_MANAGERS
from app.database.transaction import Transaction
from app.models.api_key import ApiKey
from app.repositories.api_keys import ApiKeyRepository
from app.schemas.api_key import ApiKeyOut, ApiKeyPage, ApiKeyQuery
from app.services.organizations import OrganizationService
from app.utils.security import token_digest
from app.utils.time import utcnow

KEY_PREFIX = "nexus_"
DISPLAY_PREFIX_LENGTH = 14
TOKEN_LENGTH = len(KEY_PREFIX) + 43


class ApiKeyService:
    def __init__(
        self,
        keys: ApiKeyRepository,
        organizations: OrganizationService,
        transaction: Transaction,
    ) -> None:
        self._keys = keys
        self._organizations = organizations
        self._transaction = transaction

    async def _require_project(
        self, organization_id: UUID, project_id: UUID, user_id: UUID
    ) -> None:
        await self._organizations.require_membership(
            organization_id,
            user_id,
            allowed_roles=KEY_MANAGERS,
        )
        if not await self._keys.can_manage(organization_id, project_id, user_id):
            raise NotFound("Project not found")

    async def list_keys(
        self, organization_id: UUID, project_id: UUID, user_id: UUID
    ) -> list[ApiKey]:
        await self._require_project(organization_id, project_id, user_id)
        return await self._keys.list_keys(organization_id, project_id, user_id)

    async def page_keys(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, query: ApiKeyQuery
    ) -> ApiKeyPage:
        await self._require_project(organization_id, project_id, user_id)
        rows, total, active = await self._keys.page_keys(
            organization_id,
            project_id,
            user_id,
            offset=(query.page - 1) * query.page_size,
            limit=query.page_size,
            search=query.search.strip(),
            active_only=query.active_only,
        )
        return ApiKeyPage(
            items=[ApiKeyOut.model_validate(row) for row in rows], total=total, active=active
        )

    async def create_key(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        name: str,
    ) -> tuple[ApiKey, str]:
        await self._require_project(organization_id, project_id, user_id)
        secret = KEY_PREFIX + token_urlsafe(32)
        key = await self._keys.create_key(
            organization_id,
            project_id,
            user_id,
            name=name,
            prefix=secret[:DISPLAY_PREFIX_LENGTH],
            digest=token_digest(secret),
        )
        if key is None:
            raise NotFound("Project not found")
        await self._transaction.commit()
        return key, secret

    async def revoke_key(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        key_id: UUID,
    ) -> None:
        await self._require_project(organization_id, project_id, user_id)
        if not await self._keys.revoke_key(organization_id, project_id, user_id, key_id, utcnow()):
            raise NotFound("API key not found")
        await self._transaction.commit()


class GatewayAuthService:
    def __init__(self, keys: ApiKeyRepository) -> None:
        self._keys = keys

    async def authenticate(self, secret: str | None) -> GatewayPrincipal:
        if secret and len(secret) == TOKEN_LENGTH and secret.startswith(KEY_PREFIX):
            key = await self._keys.find_active(token_digest(secret))
            if key is not None:
                return GatewayPrincipal(key.id, key.organization_id, key.project_id)
        raise Unauthorized("Invalid API key")

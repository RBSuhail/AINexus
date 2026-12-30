from uuid import UUID

from pydantic import SecretStr

from app.core.errors import Conflict, Unavailable
from app.core.provider_config import ProviderName
from app.core.roles import PROVIDER_MANAGERS
from app.database.transaction import Transaction
from app.models.provider_config import ProviderConfig
from app.repositories.provider_configs import ProviderConfigRepository
from app.services.organizations import OrganizationService
from app.utils.provider_credentials import ProviderCipher
from app.utils.time import utcnow


class ProviderConfigService:
    def __init__(
        self,
        providers: ProviderConfigRepository,
        organizations: OrganizationService,
        cipher: ProviderCipher,
        transaction: Transaction,
    ) -> None:
        self._providers = providers
        self._organizations = organizations
        self._cipher = cipher
        self._transaction = transaction

    async def list_configs(
        self, organization_id: UUID, user_id: UUID
    ) -> tuple[bool, list[ProviderConfig]]:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=PROVIDER_MANAGERS
        )
        return self._cipher.available, await self._providers.list_configs(organization_id, user_id)

    async def save(
        self,
        organization_id: UUID,
        user_id: UUID,
        provider: ProviderName,
        model: str,
        enabled: bool,
        api_key: SecretStr | None,
    ) -> ProviderConfig:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=PROVIDER_MANAGERS
        )
        if enabled and not self._cipher.available:
            raise Unavailable("Provider credential encryption is unavailable")
        encrypted = self._cipher.encrypt(organization_id, provider, api_key) if api_key else None
        configuration = await self._providers.save(
            organization_id,
            user_id,
            provider,
            model=model,
            enabled=enabled,
            encrypted_key=encrypted,
            now=utcnow(),
        )
        if configuration is None:
            raise Conflict("Supply an API key to configure this provider")
        if enabled and encrypted is None:
            self._cipher.decrypt(organization_id, provider, configuration.encrypted_key)
        await self._transaction.commit()
        return configuration

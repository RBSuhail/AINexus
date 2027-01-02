from uuid import UUID, uuid4

from pydantic import SecretStr

from app.core.errors import Conflict, Unavailable
from app.core.model_catalog import CATALOG, configured_models
from app.core.provider_config import ProviderName
from app.core.roles import PROVIDER_MANAGERS
from app.database.transaction import Transaction
from app.models.provider_config import ProviderConfig
from app.models.usage import ModelPrice
from app.repositories.provider_configs import ProviderConfigRepository
from app.repositories.usage import UsageRepository
from app.schemas.provider_config import ProviderModelOut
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
        usage: UsageRepository,
    ) -> None:
        self._providers = providers
        self._organizations = organizations
        self._cipher = cipher
        self._transaction = transaction
        self._usage = usage

    async def list_configs(
        self, organization_id: UUID, user_id: UUID
    ) -> tuple[bool, list[ProviderConfig], dict[ProviderName, list[ProviderModelOut]]]:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=PROVIDER_MANAGERS
        )
        configs = await self._providers.list_configs(organization_id, user_id)
        prices = {
            price.model: price for price in await self._usage.prices(organization_id, user_id)
        }
        primary = {config.provider: config.model for config in configs}
        options: dict[ProviderName, list[ProviderModelOut]] = {}
        for provider in ProviderName:
            catalog = {item.name: item for item in CATALOG.get(provider, ())}
            models = list(catalog)
            if provider in primary and primary[provider] not in catalog:
                models.insert(0, primary[provider])
            options[provider] = []
            for model in models:
                current = prices.get(f"{provider}/{model}") or catalog.get(model)
                options[provider].append(
                    ProviderModelOut(
                        model=model,
                        input_per_million=current.input_per_million if current else None,
                        output_per_million=current.output_per_million if current else None,
                    )
                )
        return self._cipher.available, configs, options

    async def save(
        self,
        organization_id: UUID,
        user_id: UUID,
        provider: ProviderName,
        model: str,
        enabled: bool,
        api_key: SecretStr | None,
        include_catalog_models: bool | None = None,
        selected_models: list[str] | None = None,
    ) -> ProviderConfig:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=PROVIDER_MANAGERS
        )
        if enabled and not self._cipher.available:
            raise Unavailable("Provider credential encryption is unavailable")
        catalog = CATALOG.get(provider, ())
        if selected_models is not None:
            if include_catalog_models is not None:
                raise Conflict("Specify individual models or the legacy catalog switch")
            allowed = {model, *(item.name for item in catalog)}
            if not set(selected_models) <= allowed or len(set(selected_models)) != len(
                selected_models
            ):
                raise Conflict("Select distinct models from this provider")
            if not catalog:
                raise Conflict("This provider supports only its configured model")
            include_catalog_models = False
        if include_catalog_models and not catalog:
            raise Conflict("This provider has no catalog additions")
        if (
            catalog
            and await self._usage.organization(organization_id, user_id=user_id, lock=True) is None
        ):
            raise Conflict("Organization is unavailable")
        now = utcnow()
        encrypted = self._cipher.encrypt(organization_id, provider, api_key) if api_key else None
        configuration = await self._providers.save(
            organization_id,
            user_id,
            provider,
            model=model,
            enabled=enabled,
            encrypted_key=encrypted,
            now=now,
            include_catalog_models=include_catalog_models,
            selected_models=selected_models,
        )
        if configuration is None:
            raise Conflict("Supply an API key to configure this provider")
        if enabled and encrypted is None:
            self._cipher.decrypt(organization_id, provider, configuration.encrypted_key)
        selected = configured_models(
            provider,
            configuration.model,
            configuration.include_catalog_models,
            configuration.selected_models,
        )
        for item in catalog:
            if item.name not in selected:
                continue
            alias = f"{provider}/{item.name}"
            if await self._usage.price(organization_id, alias) is None:
                self._usage.add(
                    ModelPrice(
                        id=uuid4(),
                        organization_id=organization_id,
                        model=alias,
                        created_at=now,
                        input_per_million=item.input_per_million,
                        output_per_million=item.output_per_million,
                        reservation_usd=item.reservation_usd,
                    )
                )
        await self._transaction.commit()
        return configuration

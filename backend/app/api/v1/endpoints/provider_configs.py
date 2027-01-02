from uuid import UUID

from fastapi import APIRouter

from app.core.model_catalog import CATALOG
from app.core.provider_config import ProviderName
from app.dependencies.gateway import ProviderConfigs
from app.http.auth import CurrentUser
from app.schemas.provider_config import (
    ProviderConfigOut,
    ProviderConfigSave,
    ProviderConfigurations,
)

router = APIRouter(prefix="/organizations/{organization_id}/providers")


@router.get("", response_model=ProviderConfigurations)
async def list_provider_configs(
    organization_id: UUID,
    providers: ProviderConfigs,
    user: CurrentUser,
) -> ProviderConfigurations:
    available, configurations, options = await providers.list_configs(organization_id, user.id)
    return ProviderConfigurations(
        encryption_available=available,
        model_options=options,
        catalog_models={
            provider: [item.name for item in models] for provider, models in CATALOG.items()
        },
        providers=[
            ProviderConfigOut.model_validate(configuration) for configuration in configurations
        ],
    )


@router.put("/{provider}", response_model=ProviderConfigOut)
async def save_provider_config(
    organization_id: UUID,
    provider: ProviderName,
    data: ProviderConfigSave,
    providers: ProviderConfigs,
    user: CurrentUser,
) -> ProviderConfigOut:
    configuration = await providers.save(
        organization_id,
        user.id,
        provider,
        data.model,
        data.enabled,
        data.api_key,
        data.include_catalog_models,
        data.selected_models,
    )
    return ProviderConfigOut.model_validate(configuration)

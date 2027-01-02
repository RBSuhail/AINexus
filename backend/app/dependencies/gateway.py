from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_session
from app.dependencies.providers import AppSettings, Organizations, Session
from app.dependencies.usage import get_gateway_usage
from app.providers.mock import MOCK_MODEL, MockChatProvider
from app.providers.transport import ProviderTransport
from app.repositories.api_keys import ApiKeyRepository
from app.repositories.provider_configs import ProviderConfigRepository
from app.repositories.routing import RoutingRepository
from app.repositories.usage import UsageRepository
from app.services.api_keys import ApiKeyService, GatewayAuthService
from app.services.chat import ChatService
from app.services.gateway_limits import GatewayRateLimiter
from app.services.gateway_usage import GatewayUsage
from app.services.live_models import LiveModelService
from app.services.model_registry import ModelRegistry
from app.services.provider_configs import ProviderConfigService
from app.services.response_cache import ResponseCache
from app.services.routing import RoutingService
from app.utils.provider_credentials import ProviderCipher

# The gateway authenticates before sending any frames and releases the session before streaming.
GatewaySession = Annotated[AsyncSession, Depends(get_session, scope="function")]


async def get_key_repository(session: Session) -> ApiKeyRepository:
    return ApiKeyRepository(session)


async def get_key_service(
    keys: Annotated[ApiKeyRepository, Depends(get_key_repository)],
    organizations: Organizations,
    session: Session,
) -> ApiKeyService:
    return ApiKeyService(keys, organizations, session)


async def get_gateway_key_repository(session: GatewaySession) -> ApiKeyRepository:
    return ApiKeyRepository(session)


async def get_gateway_auth_service(
    keys: Annotated[ApiKeyRepository, Depends(get_gateway_key_repository)],
) -> GatewayAuthService:
    return GatewayAuthService(keys)


ApiKeys = Annotated[ApiKeyService, Depends(get_key_service)]
GatewayAuth = Annotated[GatewayAuthService, Depends(get_gateway_auth_service)]


async def get_provider_cipher(settings: AppSettings) -> ProviderCipher:
    return ProviderCipher(settings.provider_encryption_key)


Cipher = Annotated[ProviderCipher, Depends(get_provider_cipher)]


async def get_provider_repository(session: Session) -> ProviderConfigRepository:
    return ProviderConfigRepository(session)


async def get_provider_config_service(
    providers: Annotated[ProviderConfigRepository, Depends(get_provider_repository)],
    organizations: Organizations,
    cipher: Cipher,
    session: Session,
) -> ProviderConfigService:
    return ProviderConfigService(
        providers, organizations, cipher, session, UsageRepository(session)
    )


async def get_provider_transport(request: Request) -> ProviderTransport | None:
    client = getattr(request.app.state, "provider_http", None)
    return ProviderTransport(client) if client is not None else None


async def get_live_model_service(
    session: GatewaySession,
    cipher: Cipher,
    transport: Annotated[ProviderTransport | None, Depends(get_provider_transport)],
) -> LiveModelService:
    return LiveModelService(ProviderConfigRepository(session), cipher, transport, session)


async def get_routing_service(
    session: Session,
    organizations: Organizations,
    providers: Annotated[ProviderConfigRepository, Depends(get_provider_repository)],
) -> RoutingService:
    return RoutingService(RoutingRepository(session), providers, organizations, session)


async def get_chat_service(
    request: Request,
    session: GatewaySession,
    settings: AppSettings,
    live: Annotated[LiveModelService, Depends(get_live_model_service)],
    usage: Annotated[GatewayUsage, Depends(get_gateway_usage)],
) -> ChatService:
    redis = getattr(request.app.state, "gateway_redis", None)
    return ChatService(
        ModelRegistry({MOCK_MODEL: MockChatProvider()}, live),
        RoutingRepository(session),
        GatewayRateLimiter(redis, settings.gateway_requests_per_minute),
        ResponseCache(redis) if redis is not None else None,
        usage,
        session,
    )


Routing = Annotated[RoutingService, Depends(get_routing_service)]


Chat = Annotated[ChatService, Depends(get_chat_service)]
ProviderConfigs = Annotated[ProviderConfigService, Depends(get_provider_config_service)]

from typing import Annotated

from fastapi import Depends

from app.database.session import session_factory
from app.dependencies.providers import Organizations, Session
from app.repositories.provider_configs import ProviderConfigRepository
from app.repositories.usage import UsageRepository
from app.services.gateway_usage import GatewayUsage
from app.services.usage import UsageService


def get_gateway_usage() -> GatewayUsage:
    return GatewayUsage(session_factory)


def get_usage_service(session: Session, organizations: Organizations) -> UsageService:
    return UsageService(
        UsageRepository(session), ProviderConfigRepository(session), organizations, session
    )


UsageManagement = Annotated[UsageService, Depends(get_usage_service)]

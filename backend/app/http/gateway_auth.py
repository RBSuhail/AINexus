from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.provider_config import GatewayPrincipal
from app.dependencies.gateway import GatewayAuth

gateway_bearer = HTTPBearer(auto_error=False, scheme_name="ProjectApiKey")


async def require_gateway_key(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(gateway_bearer)],
    auth: GatewayAuth,
) -> GatewayPrincipal:
    return await auth.authenticate(credentials.credentials if credentials else None)


GatewayKey = Annotated[GatewayPrincipal, Depends(require_gateway_key)]

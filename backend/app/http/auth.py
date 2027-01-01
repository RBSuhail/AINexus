from typing import Annotated

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.errors import Forbidden
from app.dependencies.providers import AppSettings, Auth, Organizations
from app.models.user import User

bearer = HTTPBearer()


async def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer)],
    auth: Auth,
) -> User:
    return await auth.authenticate_access_token(credentials.credentials)


AuthenticatedUser = Annotated[User, Depends(current_user)]


async def tenant_user(user: AuthenticatedUser, organizations: Organizations) -> User:
    if await organizations.is_platform_admin(user.id):
        raise Forbidden("The platform admin can only use organization setup")
    return user


CurrentUser = Annotated[User, Depends(tenant_user)]


def require_session_origin(request: Request, settings: AppSettings) -> None:
    origin = request.headers.get("origin")
    if origin and origin not in {str(request.base_url).rstrip("/"), *settings.cors_origins}:
        raise HTTPException(status_code=403, detail="Origin is not allowed")

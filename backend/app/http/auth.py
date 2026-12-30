from typing import Annotated

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.dependencies.providers import AppSettings, Auth
from app.models.user import User

bearer = HTTPBearer()


async def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer)],
    auth: Auth,
) -> User:
    return await auth.authenticate_access_token(credentials.credentials)


CurrentUser = Annotated[User, Depends(current_user)]


def require_session_origin(request: Request, settings: AppSettings) -> None:
    origin = request.headers.get("origin")
    if origin and origin not in {str(request.base_url).rstrip("/"), *settings.cors_origins}:
        raise HTTPException(status_code=403, detail="Origin is not allowed")

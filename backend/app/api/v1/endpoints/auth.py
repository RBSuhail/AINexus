from fastapi import APIRouter, Depends, Request, Response

from app.dependencies.providers import AppSettings, Auth
from app.http.auth import AuthenticatedUser, require_session_origin
from app.http.cookies import COOKIE_NAME, clear_refresh_cookie
from app.http.responses import token_response
from app.schemas.auth import AccountProfile, Credentials, Token

router = APIRouter(prefix="/auth", dependencies=[Depends(require_session_origin)])


@router.get("/me", response_model=AccountProfile)
async def read_profile(user: AuthenticatedUser, response: Response) -> AccountProfile:
    response.headers["Cache-Control"] = "no-store"
    return AccountProfile(email=user.email)


@router.post("/register", response_model=Token, status_code=201)
async def register(
    data: Credentials, auth: Auth, response: Response, settings: AppSettings
) -> Token:
    grant = await auth.register(data.email, data.password.get_secret_value())
    return token_response(response, grant, secure=settings.refresh_cookie_secure)


@router.post("/login", response_model=Token)
async def login(
    data: Credentials,
    auth: Auth,
    request: Request,
    response: Response,
    settings: AppSettings,
) -> Token:
    peer = request.client.host if request.client else "unknown"
    grant = await auth.login(data.email, data.password.get_secret_value(), peer)
    return token_response(response, grant, secure=settings.refresh_cookie_secure)


@router.post("/refresh", response_model=Token)
async def refresh(auth: Auth, request: Request, response: Response, settings: AppSettings) -> Token:
    grant = await auth.rotate_session(request.cookies.get(COOKIE_NAME))
    return token_response(response, grant, secure=settings.refresh_cookie_secure)


@router.post("/logout", status_code=204)
async def logout(auth: Auth, request: Request, response: Response, settings: AppSettings) -> None:
    await auth.end_session(request.cookies.get(COOKIE_NAME))
    clear_refresh_cookie(response, secure=settings.refresh_cookie_secure)

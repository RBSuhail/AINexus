from fastapi import Response

from app.http.cookies import set_refresh_cookie
from app.schemas.auth import Token
from app.services.auth import SessionGrant


def token_response(response: Response, grant: SessionGrant, *, secure: bool) -> Token:
    set_refresh_cookie(response, grant.refresh_token, grant.lifetime, secure=secure)
    return Token(access_token=grant.access_token, user_id=grant.user_id)

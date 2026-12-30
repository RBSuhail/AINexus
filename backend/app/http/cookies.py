from datetime import timedelta

from fastapi import Response

COOKIE_NAME = "nexus_refresh"
COOKIE_PATH = "/api/v1/auth"


def set_refresh_cookie(
    response: Response, token: str, lifetime: timedelta, *, secure: bool
) -> None:
    response.headers["Cache-Control"] = "no-store"
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=int(lifetime.total_seconds()),
        path=COOKIE_PATH,
        secure=secure,
        httponly=True,
        samesite="strict",
    )


def clear_refresh_cookie(response: Response, *, secure: bool) -> None:
    response.headers["Cache-Control"] = "no-store"
    response.delete_cookie(
        COOKIE_NAME,
        path=COOKIE_PATH,
        secure=secure,
        httponly=True,
        samesite="strict",
    )

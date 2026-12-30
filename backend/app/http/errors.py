from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.core.errors import (
    Conflict,
    Forbidden,
    LoginThrottled,
    NotFound,
    ServiceError,
    Unauthorized,
    Unavailable,
)

ERROR_STATUS = {
    Unauthorized: 401,
    Forbidden: 403,
    NotFound: 404,
    Conflict: 409,
    LoginThrottled: 429,
    Unavailable: 503,
}


async def service_error(_: Request, exc: ServiceError) -> JSONResponse:
    headers = {"Retry-After": str(exc.retry_after)} if isinstance(exc, LoginThrottled) else None
    return JSONResponse(
        status_code=ERROR_STATUS[type(exc)],
        content={"detail": str(exc)},
        headers=headers,
    )


async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "detail": [
                {"loc": error["loc"], "type": error["type"], "msg": "Invalid value"}
                for error in exc.errors()
            ]
        },
    )

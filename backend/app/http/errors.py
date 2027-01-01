from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.core.errors import (
    BudgetExceeded,
    Conflict,
    Forbidden,
    GatewayThrottled,
    InvalidChatRequest,
    LoginThrottled,
    NotFound,
    PriceRequired,
    ServiceError,
    Unauthorized,
    Unavailable,
    UpstreamFailure,
)

ERROR_STATUS = {
    BudgetExceeded: 429,
    PriceRequired: 503,
    Unauthorized: 401,
    Forbidden: 403,
    NotFound: 404,
    Conflict: 409,
    LoginThrottled: 429,
    GatewayThrottled: 429,
    Unavailable: 503,
    UpstreamFailure: 502,
    InvalidChatRequest: 400,
}


async def service_error(request: Request, exc: ServiceError) -> JSONResponse:
    if request.url.path.startswith("/v1/"):
        status = ERROR_STATUS[type(exc)]
        if isinstance(exc, Unauthorized):
            return gateway_error(401, "Invalid API key", "invalid_api_key")
        if isinstance(exc, BudgetExceeded):
            return gateway_error(429, str(exc), "budget_exceeded")
        if isinstance(exc, PriceRequired):
            return gateway_error(503, str(exc), "model_price_required")
        if isinstance(exc, GatewayThrottled):
            response = gateway_error(429, str(exc), "rate_limit_exceeded")
            response.headers["Retry-After"] = str(exc.retry_after)
            return response
        if isinstance(exc, Unavailable):
            return gateway_error(503, str(exc), "gateway_unavailable")
        if isinstance(exc, NotFound):
            return gateway_error(404, "Model not found", "model_not_found")
        if isinstance(exc, InvalidChatRequest):
            return gateway_error(400, str(exc), "invalid_request")
        if isinstance(exc, UpstreamFailure):
            return gateway_error(502, str(exc), exc.code)
        return gateway_error(status, "The gateway could not complete the request", "gateway_error")

    headers = {"Retry-After": str(exc.retry_after)} if isinstance(exc, LoginThrottled) else None
    return JSONResponse(
        status_code=ERROR_STATUS[type(exc)],
        content={"detail": str(exc)},
        headers=headers,
    )


def gateway_error(status: int, message: str, code: str) -> JSONResponse:
    headers = {"Cache-Control": "no-store"}
    if status == 401:
        headers["WWW-Authenticate"] = "Bearer"
    return JSONResponse(
        status_code=status,
        headers=headers,
        content=gateway_error_body(status, message, code),
    )


def gateway_error_body(status: int, message: str, code: str) -> dict[str, dict[str, str | None]]:
    return {
        "error": {
            "message": message,
            "type": "invalid_request_error" if status < 500 else "server_error",
            "param": None,
            "code": code,
        }
    }


async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    if request.url.path.startswith("/v1/"):
        return gateway_error(400, "Invalid chat completion request", "invalid_request")
    return JSONResponse(
        status_code=422,
        content={
            "detail": [
                {"loc": error["loc"], "type": error["type"], "msg": "Invalid value"}
                for error in exc.errors()
            ]
        },
    )

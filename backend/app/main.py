from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from redis.asyncio import Redis
from redis.asyncio.retry import Retry
from redis.backoff import NoBackoff

from app.api.gateway.routes import router as gateway_router
from app.api.health import router as health_router
from app.api.v1.routes import router as v1_router
from app.core.config import get_settings
from app.core.errors import ServiceError
from app.http.errors import service_error, validation_error


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    async with AsyncExitStack() as stack:
        app.state.provider_http = await stack.enter_async_context(
            httpx.AsyncClient(timeout=httpx.Timeout(60, connect=5, write=10, pool=5), trust_env=False)
        )
        app.state.gateway_redis = await stack.enter_async_context(
            Redis.from_url(
                settings.redis_url.get_secret_value(),
                socket_connect_timeout=1,
                socket_timeout=1,
                retry=Retry(NoBackoff(), 0),
                protocol=2,
            )
        )
        yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="AI Nexus", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["X-Nexus-Cache", "Retry-After"],
    )
    app.exception_handler(RequestValidationError)(validation_error)
    app.exception_handler(ServiceError)(service_error)
    app.include_router(v1_router)
    app.include_router(gateway_router)
    app.include_router(health_router)
    return app


app = create_app()

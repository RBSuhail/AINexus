from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from app.api.health import router as health_router
from app.api.v1.routes import router as v1_router
from app.core.config import get_settings
from app.core.errors import ServiceError
from app.http.errors import service_error, validation_error


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="AI Nexus", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )
    app.exception_handler(RequestValidationError)(validation_error)
    app.exception_handler(ServiceError)(service_error)
    app.include_router(v1_router)
    app.include_router(health_router)
    return app


app = create_app()

from fastapi import APIRouter

from app.api.v1.endpoints import (
    api_keys,
    auth,
    evaluation_runs,
    evaluations,
    invitations,
    organizations,
    platform,
    projects,
    prompts,
    provider_configs,
    routing,
    usage,
)

router = APIRouter(prefix="/api/v1")
router.include_router(auth.router)
router.include_router(organizations.router)
router.include_router(projects.router)
router.include_router(prompts.router)
router.include_router(evaluations.router)
router.include_router(evaluation_runs.router)
router.include_router(invitations.router)
router.include_router(api_keys.router)
router.include_router(provider_configs.router)
router.include_router(routing.router)
router.include_router(usage.router)
router.include_router(platform.router)

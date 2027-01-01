from uuid import UUID

from fastapi import APIRouter

from app.dependencies.gateway import Routing
from app.dependencies.providers import AppSettings
from app.http.auth import CurrentUser
from app.models.project import Project
from app.schemas.routing import (
    CacheSettingsSave,
    RateLimitSave,
    RoutingPolicyOut,
    RoutingPolicySave,
)

router = APIRouter(prefix="/organizations/{organization_id}/projects/{project_id}/routing")


def _policy_response(project: Project, default_limit: int) -> RoutingPolicyOut:
    override = project.requests_per_minute
    return RoutingPolicyOut(
        primary_model=project.primary_model,
        fallback_model=project.fallback_model,
        requests_per_minute=default_limit if override is None else override,
        rate_limit_override=override,
        default_requests_per_minute=default_limit,
        cache_ttl_seconds=project.cache_ttl_seconds or 0,
    )


@router.get("", response_model=RoutingPolicyOut)
async def get_policy(
    organization_id: UUID,
    project_id: UUID,
    service: Routing,
    user: CurrentUser,
    settings: AppSettings,
) -> RoutingPolicyOut:
    project = await service.get(organization_id, project_id, user.id)
    return _policy_response(project, settings.gateway_requests_per_minute)


@router.put("", response_model=RoutingPolicyOut)
async def save_policy(
    organization_id: UUID,
    project_id: UUID,
    data: RoutingPolicySave,
    service: Routing,
    user: CurrentUser,
    settings: AppSettings,
) -> RoutingPolicyOut:
    project = await service.save(
        organization_id, project_id, user.id, data.primary_model, data.fallback_model
    )
    return _policy_response(project, settings.gateway_requests_per_minute)


@router.put("/rate-limit", response_model=RoutingPolicyOut)
async def save_rate_limit(
    organization_id: UUID,
    project_id: UUID,
    data: RateLimitSave,
    service: Routing,
    user: CurrentUser,
    settings: AppSettings,
) -> RoutingPolicyOut:
    project = await service.save_rate_limit(
        organization_id, project_id, user.id, data.requests_per_minute
    )
    return _policy_response(project, settings.gateway_requests_per_minute)


@router.put("/cache", response_model=RoutingPolicyOut)
async def save_cache_settings(
    organization_id: UUID,
    project_id: UUID,
    data: CacheSettingsSave,
    service: Routing,
    user: CurrentUser,
    settings: AppSettings,
) -> RoutingPolicyOut:
    project = await service.save_cache(organization_id, project_id, user.id, data.ttl_seconds)
    return _policy_response(project, settings.gateway_requests_per_minute)

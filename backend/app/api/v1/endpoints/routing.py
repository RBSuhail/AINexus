from uuid import UUID

from fastapi import APIRouter

from app.dependencies.gateway import Routing
from app.http.auth import CurrentUser
from app.schemas.routing import RoutingPolicy, RoutingPolicySave

router = APIRouter(prefix="/organizations/{organization_id}/projects/{project_id}/routing")


@router.get("", response_model=RoutingPolicy)
async def get_policy(
    organization_id: UUID,
    project_id: UUID,
    service: Routing,
    user: CurrentUser,
) -> RoutingPolicy:
    project = await service.get(organization_id, project_id, user.id)
    return RoutingPolicy.model_validate(project)


@router.put("", response_model=RoutingPolicy)
async def save_policy(
    organization_id: UUID,
    project_id: UUID,
    data: RoutingPolicySave,
    service: Routing,
    user: CurrentUser,
) -> RoutingPolicy:
    project = await service.save(
        organization_id, project_id, user.id, data.primary_model, data.fallback_model
    )
    return RoutingPolicy.model_validate(project)

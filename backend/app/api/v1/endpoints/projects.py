from uuid import UUID

from fastapi import APIRouter

from app.dependencies.providers import Projects
from app.http.auth import CurrentUser
from app.schemas.project import ProjectCreate, ProjectOut

router = APIRouter(prefix="/organizations/{organization_id}/projects")


@router.post("", response_model=ProjectOut, status_code=201)
async def create_project(
    organization_id: UUID,
    data: ProjectCreate,
    projects: Projects,
    user: CurrentUser,
) -> ProjectOut:
    project = await projects.create_project(organization_id, user.id, data.name)
    return ProjectOut.model_validate(project)


@router.get("", response_model=list[ProjectOut])
async def list_projects(
    organization_id: UUID,
    projects: Projects,
    user: CurrentUser,
) -> list[ProjectOut]:
    result = await projects.list_projects(organization_id, user.id)
    return [ProjectOut.model_validate(project) for project in result]

from fastapi import APIRouter

from app.dependencies.providers import Organizations
from app.http.auth import CurrentUser
from app.schemas.organization import OrganizationCreate, OrganizationOut

router = APIRouter(prefix="/organizations")


@router.post("", response_model=OrganizationOut, status_code=201)
async def create_organization(
    data: OrganizationCreate, organizations: Organizations, user: CurrentUser
) -> OrganizationOut:
    organization, role = await organizations.create_organization(user.id, data.name)
    return OrganizationOut.model_validate(organization, update={"role": role})


@router.get("", response_model=list[OrganizationOut])
async def list_organizations(
    organizations: Organizations, user: CurrentUser
) -> list[OrganizationOut]:
    memberships = await organizations.list_organizations(user.id)
    return [
        OrganizationOut.model_validate(organization, update={"role": role})
        for organization, role in memberships
    ]

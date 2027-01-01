from uuid import UUID

from fastapi import APIRouter, Response

from app.dependencies.providers import Organizations
from app.http.auth import AuthenticatedUser, CurrentUser
from app.schemas.organization import (
    OrganizationCapabilities,
    OrganizationMemberOut,
    OrganizationOut,
)

router = APIRouter(prefix="/organizations")


@router.get("", response_model=list[OrganizationOut])
async def list_organizations(
    organizations: Organizations, user: CurrentUser
) -> list[OrganizationOut]:
    memberships = await organizations.list_organizations(user.id)
    return [
        OrganizationOut.model_validate(organization, update={"role": role})
        for organization, role in memberships
    ]


@router.get("/capabilities", response_model=OrganizationCapabilities)
async def organization_capabilities(
    organizations: Organizations, user: AuthenticatedUser, response: Response
) -> OrganizationCapabilities:
    response.headers["Cache-Control"] = "no-store"
    return OrganizationCapabilities(
        can_create_organization=await organizations.is_platform_admin(user.id)
    )


@router.get("/{organization_id}/members", response_model=list[OrganizationMemberOut])
async def list_members(
    organization_id: UUID, organizations: Organizations, user: CurrentUser, response: Response
) -> list[OrganizationMemberOut]:
    response.headers["Cache-Control"] = "no-store"
    return [
        OrganizationMemberOut(id=member_id, email=email, role=role)
        for member_id, email, role in await organizations.list_members(
            organization_id, user.id
        )
    ]

from uuid import UUID

from fastapi import APIRouter, Response

from app.dependencies.platform import PlatformOrganizations
from app.http.auth import AuthenticatedUser
from app.schemas.invitation import InvitationOut
from app.schemas.organization import OrganizationCreate
from app.schemas.platform import OwnerInvitationInput, PlatformOrganizationOut

router = APIRouter(prefix="/platform/organizations")


@router.get("", response_model=list[PlatformOrganizationOut])
async def list_setup_organizations(
    organizations: PlatformOrganizations, user: AuthenticatedUser, response: Response
) -> list[PlatformOrganizationOut]:
    response.headers["Cache-Control"] = "no-store"
    return [
        PlatformOrganizationOut(id=org.id, name=org.name, has_owner=has_owner)
        for org, has_owner in await organizations.list(user.id)
    ]


@router.post("", response_model=PlatformOrganizationOut, status_code=201)
async def create_organization(
    data: OrganizationCreate,
    organizations: PlatformOrganizations,
    user: AuthenticatedUser,
) -> PlatformOrganizationOut:
    organization = await organizations.create(user.id, data.name)
    return PlatformOrganizationOut(id=organization.id, name=organization.name, has_owner=False)


@router.post("/{organization_id}/owner-invitation", response_model=InvitationOut, status_code=201)
async def invite_owner(
    organization_id: UUID,
    data: OwnerInvitationInput,
    organizations: PlatformOrganizations,
    user: AuthenticatedUser,
    response: Response,
) -> InvitationOut:
    code, expires_at = await organizations.invite_owner(
        organization_id, user.id, user.email, data.email
    )
    response.headers["Cache-Control"] = "no-store"
    return InvitationOut(code=code, expires_at=expires_at)

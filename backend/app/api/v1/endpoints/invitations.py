from uuid import UUID

from fastapi import APIRouter, Response

from app.dependencies.providers import Invitations
from app.http.auth import CurrentUser
from app.schemas.invitation import InvitationAcceptance, InvitationInput, InvitationOut
from app.schemas.organization import OrganizationOut

router = APIRouter()


@router.post(
    "/organizations/{organization_id}/invitations",
    response_model=InvitationOut,
    status_code=201,
)
async def create_invitation(
    organization_id: UUID,
    data: InvitationInput,
    invitations: Invitations,
    user: CurrentUser,
    response: Response,
) -> InvitationOut:
    code, expires_at = await invitations.create_invitation(
        organization_id,
        user.id,
        data.email,
        data.role,
    )
    response.headers["Cache-Control"] = "no-store"
    return InvitationOut(code=code, expires_at=expires_at)


@router.post("/invitations/accept", response_model=OrganizationOut)
async def accept_invitation(
    data: InvitationAcceptance,
    invitations: Invitations,
    user: CurrentUser,
) -> OrganizationOut:
    organization, role = await invitations.accept_invitation(user.id, user.email, data.code)
    return OrganizationOut.model_validate(organization, update={"role": role})

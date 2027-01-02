from uuid import UUID

from fastapi import APIRouter, Response

from app.dependencies.providers import Invitations
from app.http.auth import CurrentUser
from app.schemas.invitation import (
    InvitationAcceptance,
    InvitationInput,
    InvitationOut,
    PendingInvitation,
)
from app.schemas.organization import OrganizationOut

router = APIRouter()


@router.get("/organizations/{organization_id}/invitations")
async def list_pending_invitations(
    organization_id: UUID,
    invitations: Invitations,
    user: CurrentUser,
    response: Response,
) -> list[PendingInvitation]:
    response.headers["Cache-Control"] = "no-store"
    records = await invitations.list_pending(organization_id, user.id)
    return [PendingInvitation.model_validate(record) for record in records]


@router.delete("/organizations/{organization_id}/invitations/{invitation_id}", status_code=204)
async def revoke_pending_invitation(
    organization_id: UUID,
    invitation_id: UUID,
    invitations: Invitations,
    user: CurrentUser,
) -> None:
    await invitations.revoke_pending(organization_id, user.id, invitation_id)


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

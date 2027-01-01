from typing import Annotated

from fastapi import Depends

from app.dependencies.providers import Session
from app.repositories.invitations import InvitationRepository
from app.repositories.platform_admin import PlatformAdminRepository
from app.repositories.platform_organizations import PlatformOrganizationRepository
from app.services.platform_organizations import PlatformOrganizationService


def get_platform_organization_service(session: Session) -> PlatformOrganizationService:
    return PlatformOrganizationService(
        PlatformOrganizationRepository(session),
        InvitationRepository(session),
        PlatformAdminRepository(session),
        session,
    )


PlatformOrganizations = Annotated[
    PlatformOrganizationService, Depends(get_platform_organization_service)
]

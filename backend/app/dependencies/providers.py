from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.database.session import get_session
from app.repositories.health import HealthRepository
from app.repositories.invitations import InvitationRepository
from app.repositories.login_limits import LoginLimitRepository
from app.repositories.organizations import OrganizationRepository
from app.repositories.platform_admin import PlatformAdminRepository
from app.repositories.projects import ProjectRepository
from app.repositories.refresh_tokens import RefreshTokenRepository
from app.repositories.users import UserRepository
from app.services.auth import AuthService
from app.services.health import HealthService
from app.services.invitations import InvitationService
from app.services.login_limits import LoginLimitService
from app.services.organizations import OrganizationService
from app.services.projects import ProjectService

Session = Annotated[AsyncSession, Depends(get_session)]
AppSettings = Annotated[Settings, Depends(get_settings)]


async def get_user_repository(session: Session) -> UserRepository:
    return UserRepository(session)


async def get_refresh_token_repository(session: Session) -> RefreshTokenRepository:
    return RefreshTokenRepository(session)


async def get_login_limit_repository(session: Session) -> LoginLimitRepository:
    return LoginLimitRepository(session)


async def get_organization_repository(session: Session) -> OrganizationRepository:
    return OrganizationRepository(session)


async def get_project_repository(session: Session) -> ProjectRepository:
    return ProjectRepository(session)


async def get_invitation_repository(session: Session) -> InvitationRepository:
    return InvitationRepository(session)


async def get_health_repository(session: Session) -> HealthRepository:
    return HealthRepository(session)


async def get_login_limit_service(
    limits: Annotated[LoginLimitRepository, Depends(get_login_limit_repository)],
    session: Session,
) -> LoginLimitService:
    return LoginLimitService(limits, session)


async def get_auth_service(
    users: Annotated[UserRepository, Depends(get_user_repository)],
    refresh_tokens: Annotated[RefreshTokenRepository, Depends(get_refresh_token_repository)],
    login_limits: Annotated[LoginLimitService, Depends(get_login_limit_service)],
    session: Session,
    settings: AppSettings,
) -> AuthService:
    return AuthService(users, refresh_tokens, login_limits, session, settings)


async def get_organization_service(
    organizations: Annotated[OrganizationRepository, Depends(get_organization_repository)],
    session: Session,
) -> OrganizationService:
    return OrganizationService(organizations, session, PlatformAdminRepository(session))


async def get_project_service(
    projects: Annotated[ProjectRepository, Depends(get_project_repository)],
    organizations: Annotated[OrganizationService, Depends(get_organization_service)],
    session: Session,
) -> ProjectService:
    return ProjectService(projects, organizations, session)


async def get_invitation_service(
    invitations: Annotated[InvitationRepository, Depends(get_invitation_repository)],
    organizations: Annotated[OrganizationService, Depends(get_organization_service)],
    session: Session,
) -> InvitationService:
    return InvitationService(invitations, organizations, session)


async def get_health_service(
    database: Annotated[HealthRepository, Depends(get_health_repository)],
) -> HealthService:
    return HealthService(database)


Auth = Annotated[AuthService, Depends(get_auth_service)]
Organizations = Annotated[OrganizationService, Depends(get_organization_service)]
Projects = Annotated[ProjectService, Depends(get_project_service)]
Invitations = Annotated[InvitationService, Depends(get_invitation_service)]
Health = Annotated[HealthService, Depends(get_health_service)]

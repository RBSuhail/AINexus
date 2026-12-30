from uuid import UUID

from app.core.errors import Conflict, Forbidden
from app.core.roles import PROJECT_WRITERS
from app.database.transaction import Transaction
from app.models.project import Project
from app.repositories.errors import DuplicateRecord
from app.repositories.projects import ProjectRepository
from app.services.organizations import OrganizationService


class ProjectService:
    def __init__(
        self,
        projects: ProjectRepository,
        organizations: OrganizationService,
        transaction: Transaction,
    ) -> None:
        self._projects = projects
        self._organizations = organizations
        self._transaction = transaction

    async def create_project(self, organization_id: UUID, user_id: UUID, name: str) -> Project:
        await self._organizations.require_membership(
            organization_id,
            user_id,
            allowed_roles=PROJECT_WRITERS,
        )
        try:
            project = await self._projects.add_project(organization_id, user_id, name)
        except DuplicateRecord as exc:
            await self._transaction.rollback()
            raise Conflict("Project name already exists") from exc
        if project is None:
            raise Forbidden("Insufficient permission")
        await self._transaction.commit()
        return project

    async def list_projects(self, organization_id: UUID, user_id: UUID) -> list[Project]:
        await self._organizations.require_membership(organization_id, user_id)
        return await self._projects.list_projects(organization_id, user_id)

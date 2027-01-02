from uuid import UUID

from sqlalchemy import Select, insert, literal, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.core.roles import PROJECT_WRITERS
from app.models.organization import Membership
from app.models.project import Project
from app.repositories.errors import DuplicateRecord


def accessible_project_ids(
    organization_id: UUID, project_id: UUID, user_id: UUID, *, write: bool = False
) -> Select[UUID]:
    scope = (
        select(col(Project.id))
        .join(Membership, col(Membership.organization_id) == col(Project.organization_id))
        .where(
            col(Project.organization_id) == organization_id,
            col(Project.id) == project_id,
            col(Membership.user_id) == user_id,
        )
    )
    if write:
        scope = scope.where(col(Membership.role).in_(PROJECT_WRITERS))
    return scope


class ProjectRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_projects(self, organization_id: UUID, user_id: UUID) -> list[Project]:
        result = await self._session.scalars(
            select(Project)
            .join(Membership, col(Membership.organization_id) == col(Project.organization_id))
            .where(
                col(Project.organization_id) == organization_id, col(Membership.user_id) == user_id
            )
            .order_by(col(Project.name))
        )
        return list(result)

    async def add_project(
        self,
        organization_id: UUID,
        user_id: UUID,
        name: str,
    ) -> Project | None:
        permitted = select(col(Membership.organization_id), literal(name)).where(
            col(Membership.organization_id) == organization_id,
            col(Membership.user_id) == user_id,
            col(Membership.role).in_(PROJECT_WRITERS),
        )
        try:
            return await self._session.scalar(
                insert(Project)
                .from_select(["organization_id", "name"], permitted)
                .returning(Project)
            )
        except IntegrityError as exc:
            if getattr(exc.orig, "sqlstate", None) != "23505":
                raise
            raise DuplicateRecord from exc

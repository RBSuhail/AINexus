from uuid import UUID, uuid4

from sqlalchemy import insert, literal, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.models.prompt import Prompt, PromptVersion
from app.repositories.errors import DuplicateRecord
from app.repositories.projects import accessible_project_ids


class PromptRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_prompts(
        self, organization_id: UUID, project_id: UUID, user_id: UUID
    ) -> list[Prompt] | None:
        scope = accessible_project_ids(organization_id, project_id, user_id, write=False)
        if await self._session.scalar(scope) is None:
            return None
        return list(
            await self._session.scalars(
                select(Prompt).where(col(Prompt.project_id).in_(scope)).order_by(col(Prompt.name))
            )
        )

    async def create(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, name: str, draft: str
    ) -> Prompt | None:
        scope = accessible_project_ids(organization_id, project_id, user_id, write=True)
        values = scope.add_columns(literal(uuid4()), literal(name), literal(draft), literal(1))
        try:
            return await self._session.scalar(
                insert(Prompt)
                .from_select(["project_id", "id", "name", "draft", "draft_revision"], values)
                .returning(Prompt)
            )
        except IntegrityError as exc:
            if getattr(exc.orig, "sqlstate", None) != "23505":
                raise
            raise DuplicateRecord from exc

    async def get(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        prompt_id: UUID,
        *,
        write: bool = False,
    ) -> Prompt | None:
        scope = accessible_project_ids(organization_id, project_id, user_id, write=write)
        query = select(Prompt).where(col(Prompt.id) == prompt_id, col(Prompt.project_id).in_(scope))
        if write:
            query = query.with_for_update()
        return await self._session.scalar(query)

    async def versions(self, prompt: Prompt) -> list[PromptVersion]:
        return list(
            await self._session.scalars(
                select(PromptVersion)
                .where(col(PromptVersion.prompt_id) == prompt.id)
                .order_by(col(PromptVersion.version).desc())
            )
        )

    async def latest_version(self, prompt: Prompt) -> PromptVersion | None:
        return await self._session.scalar(
            select(PromptVersion)
            .where(col(PromptVersion.prompt_id) == prompt.id)
            .order_by(col(PromptVersion.version).desc())
            .limit(1)
        )

    def add_version(self, version: PromptVersion) -> None:
        self._session.add(version)

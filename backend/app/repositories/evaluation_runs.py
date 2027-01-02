from typing import cast
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute, defer
from sqlmodel import col

from app.models.evaluation_run import EvaluationRun
from app.models.prompt import Prompt, PromptVersion
from app.repositories.projects import accessible_project_ids

HISTORY_LIMIT = 25


class EvaluationRunRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def published_version(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, prompt_id: UUID, version: int
    ) -> tuple[str, PromptVersion] | None:
        scope = accessible_project_ids(organization_id, project_id, user_id, write=True)
        result = await self._session.execute(
            select(col(Prompt.name), PromptVersion)
            .join(Prompt, col(Prompt.id) == col(PromptVersion.prompt_id))
            .where(
                col(Prompt.project_id).in_(scope),
                col(Prompt.id) == prompt_id,
                col(PromptVersion.version) == version,
            )
        )
        row = result.one_or_none()
        return (row[0], row[1]) if row is not None else None

    async def list_runs(
        self, organization_id: UUID, project_id: UUID, user_id: UUID
    ) -> list[EvaluationRun] | None:
        scope = accessible_project_ids(organization_id, project_id, user_id)
        if await self._session.scalar(scope) is None:
            return None
        return list(
            await self._session.scalars(
                select(EvaluationRun)
                .options(defer(cast(InstrumentedAttribute, EvaluationRun.results)))
                .where(col(EvaluationRun.project_id).in_(scope))
                .order_by(col(EvaluationRun.created_at).desc(), col(EvaluationRun.id).desc())
                .limit(HISTORY_LIMIT)
            )
        )

    async def get_run(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, run_id: UUID
    ) -> EvaluationRun | None:
        scope = accessible_project_ids(organization_id, project_id, user_id)
        return await self._session.scalar(
            select(EvaluationRun).where(
                col(EvaluationRun.project_id).in_(scope),
                col(EvaluationRun.id) == run_id,
            )
        )

    def add(self, run: EvaluationRun) -> None:
        self._session.add(run)

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.models.evaluation import EvaluationCase, EvaluationDataset
from app.repositories.errors import DuplicateRecord
from app.repositories.projects import accessible_project_ids


class EvaluationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_datasets(
        self, organization_id: UUID, project_id: UUID, user_id: UUID
    ) -> list[EvaluationDataset] | None:
        scope = accessible_project_ids(organization_id, project_id, user_id)
        if await self._session.scalar(scope) is None:
            return None
        result = await self._session.scalars(
            select(EvaluationDataset)
            .where(col(EvaluationDataset.project_id).in_(scope))
            .order_by(col(EvaluationDataset.name))
        )
        return list(result)

    async def writable_project_id(
        self, organization_id: UUID, project_id: UUID, user_id: UUID
    ) -> UUID | None:
        scope = accessible_project_ids(organization_id, project_id, user_id, write=True)
        return await self._session.scalar(scope.with_for_update())

    async def get_dataset(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        dataset_id: UUID,
        *,
        write: bool = False,
    ) -> EvaluationDataset | None:
        scope = accessible_project_ids(organization_id, project_id, user_id, write=write)
        query = select(EvaluationDataset).where(
            col(EvaluationDataset.id) == dataset_id,
            col(EvaluationDataset.project_id).in_(scope),
        )
        if write:
            query = query.with_for_update()
        return await self._session.scalar(query)

    async def list_cases(
        self, dataset: EvaluationDataset, *, limit: int | None = None
    ) -> list[EvaluationCase]:
        result = await self._session.scalars(
            select(EvaluationCase)
            .where(col(EvaluationCase.dataset_id) == dataset.id)
            .order_by(col(EvaluationCase.name))
            .limit(limit)
        )
        return list(result)

    async def get_case(self, dataset: EvaluationDataset, case_id: UUID) -> EvaluationCase | None:
        return await self._session.scalar(
            select(EvaluationCase).where(
                col(EvaluationCase.dataset_id) == dataset.id,
                col(EvaluationCase.id) == case_id,
            )
        )

    def add(self, record: EvaluationDataset | EvaluationCase) -> None:
        self._session.add(record)

    async def delete(self, record: EvaluationDataset | EvaluationCase) -> None:
        await self._session.delete(record)

    async def flush(self) -> None:
        try:
            await self._session.flush()
        except IntegrityError as exc:
            if getattr(exc.orig, "sqlstate", None) != "23505":
                raise
            raise DuplicateRecord from exc

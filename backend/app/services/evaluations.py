from uuid import UUID

from app.core.errors import Conflict, NotFound
from app.core.roles import PROJECT_WRITERS
from app.database.transaction import Transaction
from app.models.evaluation import EvaluationCase, EvaluationDataset
from app.repositories.errors import DuplicateRecord
from app.repositories.evaluations import EvaluationRepository
from app.schemas.evaluation import CaseSave
from app.services.organizations import OrganizationService


class EvaluationService:
    def __init__(
        self,
        repository: EvaluationRepository,
        organizations: OrganizationService,
        transaction: Transaction,
    ) -> None:
        self._repository = repository
        self._organizations = organizations
        self._transaction = transaction

    async def list_datasets(
        self, organization_id: UUID, project_id: UUID, user_id: UUID
    ) -> list[EvaluationDataset]:
        await self._organizations.require_membership(organization_id, user_id)
        datasets = await self._repository.list_datasets(organization_id, project_id, user_id)
        if datasets is None:
            raise NotFound("Project not found")
        return datasets

    async def create_dataset(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, name: str
    ) -> EvaluationDataset:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=PROJECT_WRITERS
        )
        scoped_project = await self._repository.writable_project_id(
            organization_id, project_id, user_id
        )
        if scoped_project is None:
            raise NotFound("Project not found")
        dataset = EvaluationDataset(project_id=scoped_project, name=name)
        self._repository.add(dataset)
        await self._save("A dataset with this name already exists in the project")
        return dataset

    async def detail(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, dataset_id: UUID
    ) -> tuple[EvaluationDataset, list[EvaluationCase]]:
        dataset = await self._dataset(organization_id, project_id, user_id, dataset_id)
        return dataset, await self._repository.list_cases(dataset)

    async def rename_dataset(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, dataset_id: UUID, name: str
    ) -> EvaluationDataset:
        dataset = await self._dataset(organization_id, project_id, user_id, dataset_id, write=True)
        dataset.name = name
        await self._save("A dataset with this name already exists in the project")
        return dataset

    async def delete_dataset(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, dataset_id: UUID
    ) -> None:
        dataset = await self._dataset(organization_id, project_id, user_id, dataset_id, write=True)
        await self._repository.delete(dataset)
        await self._transaction.commit()

    async def save_case(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        dataset_id: UUID,
        data: CaseSave,
        *,
        case_id: UUID | None = None,
    ) -> EvaluationCase:
        dataset = await self._dataset(organization_id, project_id, user_id, dataset_id, write=True)
        rubric = data.rubric.model_dump(mode="json") if data.rubric is not None else None
        if case_id is None:
            case = EvaluationCase(
                dataset_id=dataset.id,
                name=data.name,
                variables=data.variables,
                check_type=data.check_type,
                expected=data.expected,
                rubric=rubric,
            )
            self._repository.add(case)
        else:
            case = await self._case(dataset, case_id)
            case.name = data.name
            case.variables = data.variables
            case.check_type = data.check_type
            case.expected = data.expected
            case.rubric = rubric
        await self._save("A case with this name already exists in the dataset")
        return case

    async def delete_case(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        dataset_id: UUID,
        case_id: UUID,
    ) -> None:
        dataset = await self._dataset(organization_id, project_id, user_id, dataset_id, write=True)
        await self._repository.delete(await self._case(dataset, case_id))
        await self._transaction.commit()

    async def _dataset(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        dataset_id: UUID,
        *,
        write: bool = False,
    ) -> EvaluationDataset:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=PROJECT_WRITERS if write else None
        )
        dataset = await self._repository.get_dataset(
            organization_id, project_id, user_id, dataset_id, write=write
        )
        if dataset is None:
            raise NotFound("Evaluation dataset not found")
        return dataset

    async def _case(self, dataset: EvaluationDataset, case_id: UUID) -> EvaluationCase:
        case = await self._repository.get_case(dataset, case_id)
        if case is None:
            raise NotFound("Evaluation case not found")
        return case

    async def _save(self, duplicate_message: str) -> None:
        try:
            await self._repository.flush()
        except DuplicateRecord as exc:
            await self._transaction.rollback()
            raise Conflict(duplicate_message) from exc
        await self._transaction.commit()

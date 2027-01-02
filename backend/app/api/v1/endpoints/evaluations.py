from uuid import UUID

from fastapi import APIRouter, Depends, Response

from app.dependencies.evaluations import Evaluations
from app.http.auth import CurrentUser
from app.http.cache import prevent_caching
from app.schemas.evaluation import CaseOut, CaseSave, DatasetDetail, DatasetOut, DatasetSave

router = APIRouter(
    prefix="/organizations/{organization_id}/projects/{project_id}/evaluation-datasets",
    dependencies=[Depends(prevent_caching)],
)


@router.get("")
async def list_datasets(
    organization_id: UUID, project_id: UUID, service: Evaluations, user: CurrentUser
) -> list[DatasetOut]:
    datasets = await service.list_datasets(organization_id, project_id, user.id)
    return [DatasetOut.model_validate(dataset) for dataset in datasets]


@router.post("", status_code=201)
async def create_dataset(
    organization_id: UUID,
    project_id: UUID,
    data: DatasetSave,
    service: Evaluations,
    user: CurrentUser,
) -> DatasetOut:
    dataset = await service.create_dataset(organization_id, project_id, user.id, data.name)
    return DatasetOut.model_validate(dataset)


@router.get("/{dataset_id}")
async def get_dataset(
    organization_id: UUID,
    project_id: UUID,
    dataset_id: UUID,
    service: Evaluations,
    user: CurrentUser,
) -> DatasetDetail:
    dataset, cases = await service.detail(organization_id, project_id, user.id, dataset_id)
    return DatasetDetail(
        id=dataset.id, name=dataset.name, cases=[CaseOut.model_validate(case) for case in cases]
    )


@router.put("/{dataset_id}")
async def rename_dataset(
    organization_id: UUID,
    project_id: UUID,
    dataset_id: UUID,
    data: DatasetSave,
    service: Evaluations,
    user: CurrentUser,
) -> DatasetOut:
    dataset = await service.rename_dataset(
        organization_id, project_id, user.id, dataset_id, data.name
    )
    return DatasetOut.model_validate(dataset)


@router.delete("/{dataset_id}", status_code=204)
async def delete_dataset(
    organization_id: UUID,
    project_id: UUID,
    dataset_id: UUID,
    service: Evaluations,
    user: CurrentUser,
) -> Response:
    await service.delete_dataset(organization_id, project_id, user.id, dataset_id)
    return Response(status_code=204)


@router.post("/{dataset_id}/cases", status_code=201)
async def create_case(
    organization_id: UUID,
    project_id: UUID,
    dataset_id: UUID,
    data: CaseSave,
    service: Evaluations,
    user: CurrentUser,
) -> CaseOut:
    case = await service.save_case(organization_id, project_id, user.id, dataset_id, data)
    return CaseOut.model_validate(case)


@router.put("/{dataset_id}/cases/{case_id}")
async def update_case(
    organization_id: UUID,
    project_id: UUID,
    dataset_id: UUID,
    case_id: UUID,
    data: CaseSave,
    service: Evaluations,
    user: CurrentUser,
) -> CaseOut:
    case = await service.save_case(
        organization_id, project_id, user.id, dataset_id, data, case_id=case_id
    )
    return CaseOut.model_validate(case)


@router.delete("/{dataset_id}/cases/{case_id}", status_code=204)
async def delete_case(
    organization_id: UUID,
    project_id: UUID,
    dataset_id: UUID,
    case_id: UUID,
    service: Evaluations,
    user: CurrentUser,
) -> Response:
    await service.delete_case(organization_id, project_id, user.id, dataset_id, case_id)
    return Response(status_code=204)

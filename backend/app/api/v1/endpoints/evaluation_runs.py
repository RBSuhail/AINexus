from uuid import UUID

from fastapi import APIRouter, Depends

from app.dependencies.evaluation_runs import EvaluationRuns
from app.http.auth import CurrentUser
from app.http.cache import prevent_caching
from app.schemas.evaluation_run import (
    EvaluationModelsRequest,
    EvaluationRunCreate,
    EvaluationRunDetail,
    EvaluationRunSummary,
)

router = APIRouter(
    prefix="/organizations/{organization_id}/projects/{project_id}/evaluation-runs",
    dependencies=[Depends(prevent_caching)],
)


@router.get("")
async def list_runs(
    organization_id: UUID, project_id: UUID, service: EvaluationRuns, user: CurrentUser
) -> list[EvaluationRunSummary]:
    results = await service.list_runs(organization_id, project_id, user.id)
    return [EvaluationRunSummary.model_validate(run) for run in results]


@router.post("", status_code=201)
async def run_evaluation(
    organization_id: UUID,
    project_id: UUID,
    data: EvaluationRunCreate,
    service: EvaluationRuns,
    user: CurrentUser,
) -> EvaluationRunDetail:
    run = await service.create(organization_id, project_id, user.id, data)
    return EvaluationRunDetail.model_validate(run)


@router.post("/models")
async def list_live_models(
    organization_id: UUID,
    project_id: UUID,
    data: EvaluationModelsRequest,
    service: EvaluationRuns,
    user: CurrentUser,
) -> list[str]:
    return await service.live_models(organization_id, project_id, user.id, data.gateway_key)


@router.get("/{run_id}")
async def get_run(
    organization_id: UUID,
    project_id: UUID,
    run_id: UUID,
    service: EvaluationRuns,
    user: CurrentUser,
) -> EvaluationRunDetail:
    run = await service.detail(organization_id, project_id, user.id, run_id)
    return EvaluationRunDetail.model_validate(run)

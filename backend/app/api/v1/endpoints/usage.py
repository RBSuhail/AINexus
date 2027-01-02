from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response

from app.dependencies.usage import UsageManagement
from app.http.auth import CurrentUser
from app.schemas.usage import (
    BillingOut,
    BudgetSave,
    ModelPriceOut,
    ModelPriceSave,
    TracePage,
    TraceQuery,
    UsageSummary,
)

router = APIRouter(prefix="/organizations/{organization_id}")


@router.get("/projects/{project_id}/usage", response_model=UsageSummary)
async def project_usage(
    organization_id: UUID,
    project_id: UUID,
    service: UsageManagement,
    user: CurrentUser,
    days: Annotated[int, Query(ge=1, le=30)] = 7,
) -> UsageSummary:
    return await service.project(organization_id, project_id, user.id, days)


@router.get("/projects/{project_id}/traces")
async def project_traces(
    organization_id: UUID,
    project_id: UUID,
    service: UsageManagement,
    user: CurrentUser,
    filters: Annotated[TraceQuery, Query()],
) -> TracePage:
    return await service.traces(organization_id, project_id, user.id, filters)


@router.get("/billing", response_model=BillingOut)
async def billing(organization_id: UUID, service: UsageManagement, user: CurrentUser) -> BillingOut:
    return await service.billing(organization_id, user.id)


@router.put("/billing/budget", status_code=204)
async def save_budget(
    organization_id: UUID, data: BudgetSave, service: UsageManagement, user: CurrentUser
) -> Response:
    await service.set_budget(organization_id, user.id, data.monthly_budget_usd)
    return Response(status_code=204)


@router.post("/billing/prices", status_code=201, response_model=ModelPriceOut)
async def add_price(
    organization_id: UUID, data: ModelPriceSave, service: UsageManagement, user: CurrentUser
) -> ModelPriceOut:
    return await service.add_price(organization_id, user.id, data)

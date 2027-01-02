from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response

from app.dependencies.gateway import ApiKeys
from app.http.auth import CurrentUser
from app.schemas.api_key import ApiKeyCreate, ApiKeyIssued, ApiKeyOut, ApiKeyPage, ApiKeyQuery

router = APIRouter(prefix="/organizations/{organization_id}/projects/{project_id}/api-keys")


@router.get("", response_model=list[ApiKeyOut])
async def list_api_keys(
    organization_id: UUID,
    project_id: UUID,
    keys: ApiKeys,
    user: CurrentUser,
) -> list[ApiKeyOut]:
    records = await keys.list_keys(organization_id, project_id, user.id)
    return [ApiKeyOut.model_validate(record) for record in records]


@router.get("/page")
async def page_api_keys(
    organization_id: UUID,
    project_id: UUID,
    keys: ApiKeys,
    user: CurrentUser,
    filters: Annotated[ApiKeyQuery, Query()],
) -> ApiKeyPage:
    return await keys.page_keys(organization_id, project_id, user.id, filters)


@router.post("", response_model=ApiKeyIssued, status_code=201)
async def create_api_key(
    organization_id: UUID,
    project_id: UUID,
    data: ApiKeyCreate,
    keys: ApiKeys,
    user: CurrentUser,
    response: Response,
) -> ApiKeyIssued:
    record, secret = await keys.create_key(organization_id, project_id, user.id, data.name)
    response.headers["Cache-Control"] = "no-store"
    return ApiKeyIssued.model_validate(record, update={"secret": secret})


@router.delete("/{key_id}", status_code=204)
async def revoke_api_key(
    organization_id: UUID,
    project_id: UUID,
    key_id: UUID,
    keys: ApiKeys,
    user: CurrentUser,
) -> None:
    await keys.revoke_key(organization_id, project_id, user.id, key_id)

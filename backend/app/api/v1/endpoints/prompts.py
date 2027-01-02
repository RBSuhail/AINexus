from uuid import UUID

from fastapi import APIRouter, Depends

from app.dependencies.prompts import Prompts
from app.http.auth import CurrentUser
from app.http.cache import prevent_caching
from app.schemas.prompt import (
    PromptCreate,
    PromptDetail,
    PromptDraft,
    PromptEdit,
    PromptPublish,
    PromptSummary,
    PromptVersionOut,
)

router = APIRouter(
    prefix="/organizations/{organization_id}/projects/{project_id}/prompts",
    dependencies=[Depends(prevent_caching)],
)


@router.get("")
async def list_prompts(
    organization_id: UUID, project_id: UUID, service: Prompts, user: CurrentUser
) -> list[PromptSummary]:
    prompts = await service.list_prompts(organization_id, project_id, user.id)
    return [PromptSummary.model_validate(prompt) for prompt in prompts]


@router.post("", status_code=201)
async def create_prompt(
    organization_id: UUID, project_id: UUID, data: PromptCreate, service: Prompts, user: CurrentUser
) -> PromptDraft:
    prompt = await service.create(organization_id, project_id, user.id, data)
    return PromptDraft.model_validate(prompt)


@router.get("/{prompt_id}")
async def get_prompt(
    organization_id: UUID, project_id: UUID, prompt_id: UUID, service: Prompts, user: CurrentUser
) -> PromptDetail:
    prompt, versions = await service.detail(organization_id, project_id, user.id, prompt_id)
    return PromptDetail(
        **PromptDraft.model_validate(prompt).model_dump(),
        versions=[PromptVersionOut.model_validate(version) for version in versions],
    )


@router.put("/{prompt_id}/draft")
async def save_prompt_draft(
    organization_id: UUID,
    project_id: UUID,
    prompt_id: UUID,
    data: PromptEdit,
    service: Prompts,
    user: CurrentUser,
) -> PromptDraft:
    prompt = await service.edit(organization_id, project_id, user.id, prompt_id, data)
    return PromptDraft.model_validate(prompt)


@router.post("/{prompt_id}/versions")
async def publish_prompt(
    organization_id: UUID,
    project_id: UUID,
    prompt_id: UUID,
    data: PromptPublish,
    service: Prompts,
    user: CurrentUser,
) -> PromptVersionOut:
    version = await service.publish(
        organization_id, project_id, user.id, prompt_id, data.draft_revision
    )
    return PromptVersionOut.model_validate(version)

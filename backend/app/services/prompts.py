from uuid import UUID

from app.core.errors import Conflict, NotFound
from app.core.roles import PROJECT_WRITERS
from app.database.transaction import Transaction
from app.models.prompt import Prompt, PromptVersion
from app.repositories.errors import DuplicateRecord
from app.repositories.prompts import PromptRepository
from app.schemas.prompt import PromptCreate, PromptEdit
from app.services.organizations import OrganizationService


class PromptService:
    def __init__(
        self,
        prompts: PromptRepository,
        organizations: OrganizationService,
        transaction: Transaction,
    ) -> None:
        self._prompts = prompts
        self._organizations = organizations
        self._transaction = transaction

    async def list_prompts(
        self, organization_id: UUID, project_id: UUID, user_id: UUID
    ) -> list[Prompt]:
        await self._organizations.require_membership(organization_id, user_id)
        prompts = await self._prompts.list_prompts(organization_id, project_id, user_id)
        if prompts is None:
            raise NotFound("Project not found")
        return prompts

    async def create(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, data: PromptCreate
    ) -> Prompt:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=PROJECT_WRITERS
        )
        try:
            prompt = await self._prompts.create(
                organization_id, project_id, user_id, data.name, data.draft
            )
        except DuplicateRecord as exc:
            await self._transaction.rollback()
            raise Conflict("A prompt with this name already exists in the project") from exc
        if prompt is None:
            raise NotFound("Project not found")
        await self._transaction.commit()
        return prompt

    async def _get(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        prompt_id: UUID,
        *,
        write: bool = False,
    ) -> Prompt:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=PROJECT_WRITERS if write else None
        )
        prompt = await self._prompts.get(
            organization_id, project_id, user_id, prompt_id, write=write
        )
        if prompt is None:
            raise NotFound("Prompt not found")
        return prompt

    async def detail(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, prompt_id: UUID
    ) -> tuple[Prompt, list[PromptVersion]]:
        prompt = await self._get(organization_id, project_id, user_id, prompt_id)
        return prompt, await self._prompts.versions(prompt)

    @staticmethod
    def _check_revision(prompt: Prompt, expected_revision: int) -> None:
        if prompt.draft_revision != expected_revision:
            raise Conflict("The draft has changed. Reload the prompt and try again.")

    async def edit(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        prompt_id: UUID,
        data: PromptEdit,
    ) -> Prompt:
        prompt = await self._get(organization_id, project_id, user_id, prompt_id, write=True)
        self._check_revision(prompt, data.draft_revision)
        if prompt.draft != data.draft:
            prompt.draft = data.draft
            prompt.draft_revision += 1
        await self._transaction.commit()
        return prompt

    async def publish(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, prompt_id: UUID, revision: int
    ) -> PromptVersion:
        prompt = await self._get(organization_id, project_id, user_id, prompt_id, write=True)
        self._check_revision(prompt, revision)
        latest = await self._prompts.latest_version(prompt)
        if latest is not None and latest.template == prompt.draft:
            await self._transaction.commit()
            return latest
        version = PromptVersion(
            prompt_id=prompt.id, version=latest.version + 1 if latest else 1, template=prompt.draft
        )
        self._prompts.add_version(version)
        await self._transaction.commit()
        return version

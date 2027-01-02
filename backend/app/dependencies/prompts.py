from typing import Annotated

from fastapi import Depends

from app.dependencies.providers import Organizations, Session
from app.repositories.prompts import PromptRepository
from app.services.prompts import PromptService


def get_prompt_service(session: Session, organizations: Organizations) -> PromptService:
    return PromptService(PromptRepository(session), organizations, session)


Prompts = Annotated[PromptService, Depends(get_prompt_service)]

from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import AfterValidator, StringConstraints
from sqlmodel import Field, SQLModel


def nonblank_template(value: str) -> str:
    if not value.strip():
        raise ValueError("Template cannot be blank")
    return value


Template = Annotated[
    str, StringConstraints(min_length=1, max_length=20_000), AfterValidator(nonblank_template)
]


class PromptCreate(SQLModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    draft: Template = Field(repr=False)


class PromptPublish(SQLModel):
    draft_revision: int = Field(ge=1)


class PromptEdit(PromptPublish):
    draft: Template = Field(repr=False)


class PromptSummary(SQLModel):
    id: UUID
    name: str


class PromptDraft(PromptSummary):
    draft: str = Field(repr=False)
    draft_revision: int


class PromptVersionOut(SQLModel):
    version: int
    template: str = Field(repr=False)
    published_at: datetime


class PromptDetail(PromptDraft):
    versions: list[PromptVersionOut]

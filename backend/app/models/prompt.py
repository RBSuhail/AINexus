from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, UniqueConstraint
from sqlmodel import Field, SQLModel

from app.utils.time import utcnow


class Prompt(SQLModel, table=True):
    __tablename__ = "prompts"
    __table_args__ = (UniqueConstraint("project_id", "name", name="uq_prompts_project_name"),)

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    project_id: UUID = Field(foreign_key="projects.id", ondelete="CASCADE")
    name: str = Field(max_length=120)
    draft: str = Field(max_length=20_000, repr=False)
    draft_revision: int = Field(default=1)


class PromptVersion(SQLModel, table=True):
    __tablename__ = "prompt_versions"

    prompt_id: UUID = Field(foreign_key="prompts.id", primary_key=True, ondelete="CASCADE")
    version: int = Field(primary_key=True)
    template: str = Field(max_length=20_000, repr=False)
    published_at: datetime = Field(default_factory=utcnow, sa_type=DateTime(timezone=True))

from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import JSON, DateTime, Index
from sqlmodel import Field, SQLModel

from app.utils.time import utcnow


class EvaluationRun(SQLModel, table=True):
    __tablename__ = "evaluation_runs"
    __table_args__ = (
        Index("ix_evaluation_runs_project_created", "project_id", "created_at", "id"),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    project_id: UUID = Field(foreign_key="projects.id", ondelete="CASCADE")
    dataset_id: UUID
    dataset_name: str = Field(max_length=120)
    prompt_id: UUID
    prompt_name: str = Field(max_length=120)
    prompt_version: int
    model: str = Field(max_length=120)
    judge_model: str | None = Field(default=None, max_length=120)
    passed: int
    failed: int
    errors: int
    results: list[dict[str, Any]] = Field(sa_type=JSON, repr=False)
    created_at: datetime = Field(default_factory=utcnow, sa_type=DateTime(timezone=True))

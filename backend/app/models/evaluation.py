from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import JSON, CheckConstraint, UniqueConstraint
from sqlmodel import Field, SQLModel


class EvaluationDataset(SQLModel, table=True):
    __tablename__ = "evaluation_datasets"
    __table_args__ = (
        UniqueConstraint("project_id", "name", name="uq_evaluation_datasets_project_name"),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    project_id: UUID = Field(foreign_key="projects.id", ondelete="CASCADE")
    name: str = Field(max_length=120)


class EvaluationCase(SQLModel, table=True):
    __tablename__ = "evaluation_cases"
    __table_args__ = (
        UniqueConstraint("dataset_id", "name", name="uq_evaluation_cases_dataset_name"),
        CheckConstraint(
            "(check_type = 'valid_json' AND expected IS NULL AND rubric IS NULL) OR "
            "(check_type IN ('exact_match', 'contains_text') AND expected IS NOT NULL "
            "AND rubric IS NULL) OR "
            "(check_type = 'rubric' AND expected IS NULL AND rubric IS NOT NULL)",
            name="ck_evaluation_cases_check",
        ),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    dataset_id: UUID = Field(foreign_key="evaluation_datasets.id", ondelete="CASCADE")
    name: str = Field(max_length=120)
    variables: dict[str, str] = Field(sa_type=JSON, repr=False)
    check_type: str = Field(max_length=20)
    expected: str | None = Field(default=None, max_length=20_000, repr=False)
    rubric: dict[str, Any] | None = Field(default=None, sa_type=JSON(none_as_null=True), repr=False)

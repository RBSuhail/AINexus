from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, SecretStr, model_validator
from sqlmodel import Field, SQLModel

from app.providers.mock import MOCK_MODEL
from app.schemas.evaluation import CaseOut


class EvaluationModelsRequest(SQLModel, extra="forbid", hide_input_in_errors=True):
    gateway_key: SecretStr = Field(max_length=128, repr=False)


class EvaluationRunCreate(SQLModel, extra="forbid", hide_input_in_errors=True):
    dataset_id: UUID
    prompt_id: UUID
    prompt_version: int = Field(ge=1)
    model: str = Field(default=MOCK_MODEL, min_length=1, max_length=120)
    judge_model: str | None = Field(default=None, min_length=1, max_length=120)
    gateway_key: SecretStr | None = Field(default=None, max_length=128, repr=False)

    @model_validator(mode="after")
    def require_key_for_live_run(self) -> "EvaluationRunCreate":
        if self.model != MOCK_MODEL and self.gateway_key is None:
            raise ValueError("A project gateway key is required for live runs")
        return self


type EvaluationResultError = Literal[
    "missing_variables",
    "input_too_long",
    "incomplete_response",
    "budget_exceeded",
    "model_price_required",
    "rate_limited",
    "gateway_key_invalid",
    "provider_unavailable",
    "provider_error",
    "time_limit",
    "invalid_judgment",
    "judge_input_too_long",
]


class CriterionVerdict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    criterion: int = Field(ge=1, le=8)
    passed: bool
    reason: str = Field(min_length=1, max_length=300)


class RubricJudgment(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    criteria: list[CriterionVerdict] = Field(min_length=1, max_length=8)


class EvaluationResult(CaseOut):
    status: Literal["passed", "failed", "error"]
    output: str | None = Field(default=None, repr=False)
    error: EvaluationResultError | None = None
    duration_ms: int | None = None
    request_id: str | None = None
    judge_request_id: str | None = None
    error_stage: Literal["judge"] | None = None
    rubric_score: int | None = None
    criterion_results: list[CriterionVerdict] = Field(default_factory=list, repr=False)
    missing_variables: list[str] = Field(default_factory=list, repr=False)
    prompt_tokens: int | None = None
    completion_tokens: int | None = None


class EvaluationRunSummary(SQLModel):
    id: UUID
    dataset_id: UUID
    dataset_name: str
    prompt_id: UUID
    prompt_name: str
    prompt_version: int
    model: str
    judge_model: str | None = None
    passed: int
    failed: int
    errors: int
    created_at: datetime


class EvaluationRunDetail(EvaluationRunSummary):
    results: list[EvaluationResult] = Field(repr=False)

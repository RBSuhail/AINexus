from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from sqlmodel import Field, SQLModel


class ModelPriceSave(SQLModel, extra="forbid"):
    model: str = Field(min_length=1, max_length=120)
    input_per_million: Decimal = Field(ge=0, max_digits=12, decimal_places=6)
    output_per_million: Decimal = Field(ge=0, max_digits=12, decimal_places=6)
    reservation_usd: Decimal = Field(gt=0, max_digits=12, decimal_places=6)


class ModelPriceOut(ModelPriceSave):
    id: UUID
    created_at: datetime


class BudgetSave(SQLModel, extra="forbid"):
    monthly_budget_usd: Decimal | None = Field(ge=0, max_digits=12, decimal_places=6)


class BillingOut(SQLModel):
    monthly_budget_usd: Decimal | None
    reserved_and_charged_usd: Decimal
    prices: list[ModelPriceOut]


class AttemptOut(SQLModel):
    number: int
    model: str
    status: str
    error_code: str | None
    started_at: datetime
    finished_at: datetime | None
    price_id: UUID | None
    input_tokens: int | None
    output_tokens: int | None
    estimated_usd: Decimal | None
    budget_charge_usd: Decimal | None


class RequestOut(SQLModel):
    id: str
    model: str
    status: str
    error_code: str | None
    started_at: datetime
    finished_at: datetime | None
    cached: bool
    input_tokens: int | None
    output_tokens: int | None
    attempts: list[AttemptOut]


class DailyUsage(SQLModel):
    day: date
    requests: int


class UsageSummary(SQLModel):
    requests: int
    completed: int
    failed: int
    cache_hits: int
    input_tokens: int
    output_tokens: int
    estimated_usd: Decimal
    attempts_without_estimate: int
    recent_requests: list[RequestOut]
    daily: list[DailyUsage] = Field(default_factory=list)


class TraceQuery(SQLModel):
    days: int = Field(default=7, ge=1, le=30)
    page: int = Field(default=1, ge=1, le=100_000)
    page_size: int = Field(default=10, ge=1, le=50)
    search: str = Field(default="", max_length=120)
    status: Literal["running", "completed", "failed", "cancelled"] | None = None


class TracePage(SQLModel):
    items: list[RequestOut]
    total: int

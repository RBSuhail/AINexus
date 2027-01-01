from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import BigInteger, DateTime, ForeignKeyConstraint, Index, Numeric, UniqueConstraint
from sqlmodel import Field, SQLModel

USD = Numeric(24, 12)


class ModelPrice(SQLModel, table=True):
    __tablename__ = "model_prices"
    __table_args__ = (Index("ix_model_prices_lookup", "organization_id", "model", "created_at"),)

    id: UUID = Field(primary_key=True)
    organization_id: UUID = Field(foreign_key="organizations.id", ondelete="CASCADE")
    model: str = Field(max_length=120)
    created_at: datetime = Field(sa_type=DateTime(timezone=True))
    input_per_million: Decimal = Field(sa_type=USD)
    output_per_million: Decimal = Field(sa_type=USD)
    reservation_usd: Decimal = Field(sa_type=USD)


class GatewayRequest(SQLModel, table=True):
    __tablename__ = "gateway_requests"
    __table_args__ = (
        ForeignKeyConstraint(
            ["organization_id", "project_id"],
            ["projects.organization_id", "projects.id"],
            name="fk_gateway_requests_scope",
            ondelete="CASCADE",
        ),
        UniqueConstraint("organization_id", "project_id", "id", name="uq_gateway_requests_scope"),
        Index("ix_gateway_requests_project_time", "organization_id", "project_id", "started_at"),
    )

    id: str = Field(primary_key=True, max_length=48)
    organization_id: UUID
    project_id: UUID
    model: str = Field(max_length=120)
    started_at: datetime = Field(sa_type=DateTime(timezone=True))
    finished_at: datetime | None = Field(default=None, sa_type=DateTime(timezone=True))
    status: str = Field(max_length=20)
    cached: bool = False
    error_code: str | None = Field(default=None, max_length=64)
    input_tokens: int | None = Field(default=None, sa_type=BigInteger)
    output_tokens: int | None = Field(default=None, sa_type=BigInteger)


class ProviderAttempt(SQLModel, table=True):
    __tablename__ = "provider_attempts"
    __table_args__ = (
        ForeignKeyConstraint(
            ["organization_id", "project_id", "request_id"],
            [
                "gateway_requests.organization_id",
                "gateway_requests.project_id",
                "gateway_requests.id",
            ],
            name="fk_provider_attempts_scope",
            ondelete="CASCADE",
        ),
        Index("ix_provider_attempts_org_time", "organization_id", "started_at"),
    )

    request_id: str = Field(primary_key=True, max_length=48)
    number: int = Field(primary_key=True)
    organization_id: UUID
    project_id: UUID
    model: str = Field(max_length=120)
    started_at: datetime = Field(sa_type=DateTime(timezone=True))
    finished_at: datetime | None = Field(default=None, sa_type=DateTime(timezone=True))
    status: str = Field(max_length=20)
    error_code: str | None = Field(default=None, max_length=64)
    price_id: UUID | None = Field(default=None, foreign_key="model_prices.id", ondelete="SET NULL")
    input_tokens: int | None = Field(default=None, sa_type=BigInteger)
    output_tokens: int | None = Field(default=None, sa_type=BigInteger)
    estimated_usd: Decimal | None = Field(default=None, sa_type=USD)
    budget_charge_usd: Decimal | None = Field(default=None, sa_type=USD)

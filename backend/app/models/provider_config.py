from datetime import datetime
from uuid import UUID

from sqlalchemy import Boolean, Column, DateTime, Enum, LargeBinary, false
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel

from app.core.provider_config import ProviderName
from app.utils.time import utcnow


class ProviderConfig(SQLModel, table=True):
    __tablename__ = "provider_configurations"

    organization_id: UUID = Field(
        primary_key=True,
        foreign_key="organizations.id",
        ondelete="CASCADE",
    )
    provider: ProviderName = Field(
        primary_key=True,
        sa_type=Enum(
            ProviderName,
            name="provider_name",
            native_enum=False,
            create_constraint=True,
            values_callable=lambda providers: [provider.value for provider in providers],
        ),
    )
    model: str = Field(max_length=100)
    include_catalog_models: bool = Field(
        default=False, sa_column=Column(Boolean, nullable=False, server_default=false())
    )
    selected_models: list[str] | None = Field(default=None, sa_type=JSONB(none_as_null=True))
    enabled: bool
    encrypted_key: bytes = Field(sa_type=LargeBinary, exclude=True, repr=False)
    updated_at: datetime = Field(default_factory=utcnow, sa_type=DateTime(timezone=True))

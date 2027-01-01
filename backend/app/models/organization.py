from datetime import datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, DateTime, Numeric, UniqueConstraint, false
from sqlmodel import Field, SQLModel

from app.utils.time import utcnow


class Organization(SQLModel, table=True):
    __tablename__ = "organizations"

    platform_provisioned: bool = Field(default=False, sa_column_kwargs={"server_default": false()})
    owner_invitation_digest: str | None = Field(default=None, max_length=64, exclude=True, repr=False)
    monthly_budget_usd: Decimal | None = Field(default=None, sa_type=Numeric(24, 12))
    name: str = Field(max_length=120)
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    created_at: datetime = Field(default_factory=utcnow, sa_type=DateTime(timezone=True))


class Membership(SQLModel, table=True):
    __tablename__ = "organization_members"
    __table_args__ = (
        UniqueConstraint("organization_id", "user_id"),
        CheckConstraint(
            "role IN ('owner', 'admin', 'developer', 'viewer')", name="membership_role"
        ),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    organization_id: UUID = Field(foreign_key="organizations.id", index=True, ondelete="CASCADE")
    user_id: UUID = Field(foreign_key="users.id", index=True, ondelete="CASCADE")
    role: str = Field(max_length=20)

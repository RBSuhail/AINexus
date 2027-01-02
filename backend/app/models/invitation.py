from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, UniqueConstraint, text
from sqlmodel import Field, SQLModel


class Invitation(SQLModel, table=True):
    __tablename__ = "organization_invitations"
    __table_args__ = (
        UniqueConstraint("id", name="uq_organization_invitations_id"),
        CheckConstraint(
            "role IN ('owner', 'admin', 'developer', 'viewer')", name="invitation_role"
        ),
    )

    id: UUID | None = Field(
        default=None, nullable=False, sa_column_kwargs={"server_default": text("gen_random_uuid()")}
    )
    digest: str = Field(max_length=64, primary_key=True, exclude=True, repr=False)
    organization_id: UUID = Field(foreign_key="organizations.id", index=True, ondelete="CASCADE")
    email: str = Field(max_length=320)
    role: str = Field(max_length=20)
    expires_at: datetime = Field(sa_type=DateTime(timezone=True))
    accepted_at: datetime | None = Field(default=None, sa_type=DateTime(timezone=True))

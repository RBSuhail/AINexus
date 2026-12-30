from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, ForeignKeyConstraint, UniqueConstraint
from sqlmodel import Field, SQLModel

from app.utils.time import utcnow


class ApiKey(SQLModel, table=True):
    __tablename__ = "api_keys"
    __table_args__ = (
        ForeignKeyConstraint(
            ["organization_id", "project_id"],
            ["projects.organization_id", "projects.id"],
            name="fk_api_keys_project_scope",
            ondelete="CASCADE",
        ),
        UniqueConstraint("digest", name="uq_api_keys_digest"),
    )

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    organization_id: UUID
    project_id: UUID = Field(index=True)
    name: str = Field(max_length=120)
    prefix: str = Field(max_length=16)
    digest: str = Field(max_length=64, exclude=True, repr=False)
    created_at: datetime = Field(default_factory=utcnow, sa_type=DateTime(timezone=True))
    revoked_at: datetime | None = Field(default=None, sa_type=DateTime(timezone=True))

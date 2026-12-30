from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, DateTime, UniqueConstraint
from sqlmodel import Field, SQLModel

from app.utils.time import utcnow


class Project(SQLModel, table=True):
    __tablename__ = "projects"
    __table_args__ = (
        UniqueConstraint("organization_id", "name"),
        UniqueConstraint("organization_id", "id", name="uq_projects_organization_id_id"),
        CheckConstraint("requests_per_minute >= 0", name="ck_projects_requests_per_minute"),
    )

    primary_model: str | None = Field(default=None, max_length=120)
    fallback_model: str | None = Field(default=None, max_length=120)
    requests_per_minute: int | None = Field(default=None)

    name: str = Field(max_length=120)
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    organization_id: UUID = Field(foreign_key="organizations.id", index=True, ondelete="CASCADE")
    created_at: datetime = Field(default_factory=utcnow, sa_type=DateTime(timezone=True))

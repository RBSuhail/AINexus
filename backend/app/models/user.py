from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, UniqueConstraint
from sqlmodel import Field, SQLModel

from app.utils.time import utcnow


class User(SQLModel, table=True):
    __tablename__ = "users"
    __table_args__ = (UniqueConstraint("email"),)

    id: UUID = Field(default_factory=uuid4, primary_key=True)
    email: str = Field(max_length=320, index=True)
    password_hash: str = Field(max_length=255, exclude=True, repr=False)
    created_at: datetime = Field(default_factory=utcnow, sa_type=DateTime(timezone=True))

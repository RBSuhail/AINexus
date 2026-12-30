from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime
from sqlmodel import Field, SQLModel


class RefreshToken(SQLModel, table=True):
    __tablename__ = "refresh_tokens"

    digest: str = Field(max_length=64, primary_key=True, exclude=True, repr=False)
    root_digest: str | None = Field(
        default=None,
        max_length=64,
        foreign_key="refresh_tokens.digest",
        ondelete="CASCADE",
        index=True,
        exclude=True,
        repr=False,
    )
    user_id: UUID = Field(foreign_key="users.id", index=True, ondelete="CASCADE")
    expires_at: datetime = Field(sa_type=DateTime(timezone=True))
    used_at: datetime | None = Field(default=None, sa_type=DateTime(timezone=True))
    revoked_at: datetime | None = Field(default=None, sa_type=DateTime(timezone=True))


class LoginLimit(SQLModel, table=True):
    __tablename__ = "login_limits"

    key: str = Field(max_length=70, primary_key=True)
    attempts: int
    expires_at: datetime = Field(sa_type=DateTime(timezone=True), index=True)

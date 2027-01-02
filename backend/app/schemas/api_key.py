from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import StringConstraints
from sqlmodel import Field, SQLModel


class ApiKeyCreate(SQLModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class ApiKeyOut(SQLModel):
    id: UUID
    organization_id: UUID
    project_id: UUID
    name: str
    prefix: str
    created_at: datetime
    revoked_at: datetime | None


class ApiKeyIssued(ApiKeyOut):
    secret: str = Field(repr=False)


class ApiKeyQuery(SQLModel):
    page: int = Field(default=1, ge=1, le=100_000)
    page_size: int = Field(default=10, ge=1, le=50)
    search: str = Field(default="", max_length=120)
    active_only: bool = False


class ApiKeyPage(SQLModel):
    items: list[ApiKeyOut]
    total: int
    active: int

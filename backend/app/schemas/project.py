from typing import Annotated
from uuid import UUID

from pydantic import StringConstraints
from sqlmodel import Field, SQLModel


class ProjectCreate(SQLModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class ProjectOut(SQLModel):
    name: str = Field(max_length=120)
    id: UUID
    organization_id: UUID

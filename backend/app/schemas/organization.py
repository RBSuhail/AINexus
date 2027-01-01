from typing import Annotated
from uuid import UUID

from pydantic import StringConstraints
from sqlmodel import Field, SQLModel

from app.core.roles import Role


class OrganizationCreate(SQLModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class OrganizationOut(SQLModel):
    name: str = Field(max_length=120)
    id: UUID
    role: Role


class OrganizationCapabilities(SQLModel):
    can_create_organization: bool


class OrganizationMemberOut(SQLModel):
    id: UUID
    email: str
    role: Role

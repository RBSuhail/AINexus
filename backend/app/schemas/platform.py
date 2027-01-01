from uuid import UUID

from pydantic import EmailStr
from sqlmodel import SQLModel


class PlatformOrganizationOut(SQLModel):
    id: UUID
    name: str
    has_owner: bool


class OwnerInvitationInput(SQLModel, extra="forbid"):
    email: EmailStr

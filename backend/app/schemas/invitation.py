from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import EmailStr, StringConstraints
from sqlmodel import Field, SQLModel

from app.core.roles import InvitationRole


class InvitationInput(SQLModel):
    email: EmailStr
    role: InvitationRole


class InvitationOut(SQLModel):
    code: str = Field(repr=False)
    expires_at: datetime


class InvitationAcceptance(SQLModel):
    code: Annotated[str, StringConstraints(strip_whitespace=True, min_length=43, max_length=43)] = (
        Field(repr=False)
    )


class PendingInvitation(SQLModel):
    id: UUID
    email: str
    role: InvitationRole
    expires_at: datetime

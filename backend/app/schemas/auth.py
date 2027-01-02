from typing import Literal
from uuid import UUID

from pydantic import EmailStr, SecretStr
from sqlmodel import Field, SQLModel


class Credentials(SQLModel):
    email: EmailStr
    password: SecretStr = Field(min_length=12, max_length=128)


class Token(SQLModel):
    access_token: str = Field(repr=False)
    user_id: UUID
    token_type: Literal["bearer"] = "bearer"


class AccountProfile(SQLModel):
    email: str

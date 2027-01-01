from uuid import UUID

from sqlalchemy import CheckConstraint
from sqlmodel import Field, SQLModel

PLATFORM_ADMIN_SLOT = 1


class PlatformAdmin(SQLModel, table=True):
    __tablename__ = "platform_administrator"
    __table_args__ = (CheckConstraint("slot = 1", name="ck_platform_administrator_singleton"),)

    slot: int = Field(
        default=PLATFORM_ADMIN_SLOT, primary_key=True, sa_column_kwargs={"autoincrement": False}
    )
    user_id: UUID = Field(foreign_key="users.id", ondelete="RESTRICT")

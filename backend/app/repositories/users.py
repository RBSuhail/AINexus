from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.models.user import User


class UserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_user(self, user_id: UUID) -> User | None:
        return await self._session.get(User, user_id)

    async def find_user_by_email(self, email: str) -> User | None:
        return await self._session.scalar(select(User).where(col(User.email) == email))

    async def add_user(self, email: str, password_hash: str) -> User | None:
        statement = (
            insert(User)
            .values(email=email, password_hash=password_hash)
            .on_conflict_do_nothing(index_elements=[col(User.email)])
            .returning(User)
        )
        return await self._session.scalar(statement)

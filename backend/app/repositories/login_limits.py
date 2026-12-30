from datetime import datetime

from sqlalchemy import case, delete, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.models.auth import LoginLimit


class LoginLimitRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def consume_attempt(
        self,
        key: str,
        limit: int,
        now: datetime,
        expires_at: datetime,
    ) -> bool:
        expired = col(LoginLimit.expires_at) <= now
        statement = insert(LoginLimit).values(key=key, attempts=1, expires_at=expires_at)
        result = await self._session.scalar(
            statement.on_conflict_do_update(
                index_elements=[col(LoginLimit.key)],
                set_={
                    "attempts": case((expired, 1), else_=col(LoginLimit.attempts) + 1),
                    "expires_at": case((expired, expires_at), else_=col(LoginLimit.expires_at)),
                },
                where=or_(expired, col(LoginLimit.attempts) < limit),
            ).returning(col(LoginLimit.key))
        )
        return result is not None

    async def prune_expired_limits(self, now: datetime) -> None:
        stale = (
            select(col(LoginLimit.key))
            .where(col(LoginLimit.expires_at) <= now)
            .order_by(col(LoginLimit.expires_at))
            .limit(32)
            .with_for_update(skip_locked=True)
        )
        await self._session.execute(delete(LoginLimit).where(col(LoginLimit.key).in_(stale)))

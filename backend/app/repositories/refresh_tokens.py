from datetime import datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.models.auth import RefreshToken


class RefreshTokenRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def lock_token_family(
        self,
        digest: str,
    ) -> tuple[RefreshToken, RefreshToken] | None:
        record = (
            await self._session.execute(
                select(col(RefreshToken.root_digest)).where(col(RefreshToken.digest) == digest)
            )
        ).one_or_none()
        if record is None:
            return None

        # Serialize every rotation and revocation on the original row.
        root = await self._session.get(
            RefreshToken, record.root_digest or digest, with_for_update=True
        )
        if root is None:
            return None
        presented = root if digest == root.digest else await self._session.get(RefreshToken, digest)
        if presented is None:
            return None
        return root, presented

    def add_refresh_token(
        self,
        *,
        digest: str,
        user_id: UUID,
        expires_at: datetime,
        root_digest: str | None = None,
    ) -> None:
        self._session.add(
            RefreshToken(
                digest=digest,
                user_id=user_id,
                expires_at=expires_at,
                root_digest=root_digest,
            )
        )

    def mark_used(self, token: RefreshToken, now: datetime) -> None:
        token.used_at = now

    def revoke(self, root: RefreshToken, now: datetime) -> None:
        root.revoked_at = now

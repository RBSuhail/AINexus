from datetime import timedelta

from app.core.errors import LoginThrottled
from app.database.transaction import Transaction
from app.repositories.login_limits import LoginLimitRepository
from app.utils.security import token_digest
from app.utils.time import utcnow

WINDOW = timedelta(minutes=5)
IP_LIMIT = 30
EMAIL_LIMIT = 5


class LoginLimitService:
    def __init__(self, limits: LoginLimitRepository, transaction: Transaction) -> None:
        self._limits = limits
        self._transaction = transaction

    async def enforce_login_limit(self, peer: str, email: str) -> None:
        now = utcnow()
        expires_at = now + WINDOW
        allowed = await self._limits.consume_attempt(
            f"ip:{token_digest(peer)}",
            IP_LIMIT,
            now,
            expires_at,
        ) and await self._limits.consume_attempt(
            f"email:{token_digest(email)}",
            EMAIL_LIMIT,
            now,
            expires_at,
        )
        await self._transaction.commit()
        # Leave attempt counters committed before reclaiming expired entries.
        await self._limits.prune_expired_limits(now)
        await self._transaction.commit()
        if not allowed:
            raise LoginThrottled(int(WINDOW.total_seconds()))

from asyncio import to_thread
from dataclasses import dataclass, field
from datetime import timedelta
from uuid import UUID

import jwt

from app.core.config import Settings
from app.core.errors import Conflict, Unauthorized
from app.database.transaction import Transaction
from app.models.auth import RefreshToken
from app.models.user import User
from app.repositories.refresh_tokens import RefreshTokenRepository
from app.repositories.users import UserRepository
from app.services.login_limits import LoginLimitService
from app.utils.security import (
    decode_access_token,
    hash_password,
    issue_access_token,
    new_opaque_token,
    token_digest,
    verify_password,
)
from app.utils.time import utcnow

SESSION_LIFETIME = timedelta(days=30)
DUMMY_PASSWORD_HASH = hash_password("unused-login-placeholder")


@dataclass(frozen=True, slots=True)
class SessionGrant:
    user_id: UUID
    access_token: str = field(repr=False)
    refresh_token: str = field(repr=False)
    lifetime: timedelta


class AuthService:
    def __init__(
        self,
        users: UserRepository,
        refresh_tokens: RefreshTokenRepository,
        login_limits: LoginLimitService,
        transaction: Transaction,
        settings: Settings,
    ) -> None:
        self._users = users
        self._refresh_tokens = refresh_tokens
        self._login_limits = login_limits
        self._transaction = transaction
        self._settings = settings

    async def authenticate_access_token(self, token: str) -> User:
        try:
            user_id = decode_access_token(token, self._settings)
        except (jwt.InvalidTokenError, ValueError, KeyError) as exc:
            raise Unauthorized("Invalid access token") from exc

        user = await self._users.get_user(user_id)
        if user is None:
            raise Unauthorized("Invalid access token")
        return user

    async def register(self, email: str, password: str) -> SessionGrant:
        password_hash = await to_thread(hash_password, password)
        user = await self._users.add_user(email.lower(), password_hash)
        if user is None:
            await self._transaction.rollback()
            raise Conflict("Email already registered")
        return await self._start_session(user.id)

    async def login(self, email: str, password: str, peer: str) -> SessionGrant:
        email = email.lower()
        await self._login_limits.enforce_login_limit(peer, email)
        user = await self._users.find_user_by_email(email)
        password_hash = user.password_hash if user is not None else DUMMY_PASSWORD_HASH
        valid = await to_thread(verify_password, password, password_hash)
        if user is None or not valid:
            raise Unauthorized("Invalid credentials")
        return await self._start_session(user.id)

    async def _start_session(self, user_id: UUID) -> SessionGrant:
        raw, digest = new_opaque_token()
        self._refresh_tokens.add_refresh_token(
            digest=digest,
            user_id=user_id,
            expires_at=utcnow() + SESSION_LIFETIME,
        )
        await self._transaction.commit()
        return SessionGrant(
            user_id, issue_access_token(user_id, self._settings), raw, SESSION_LIFETIME
        )

    async def _locked_tokens(
        self,
        raw: str | None,
    ) -> tuple[RefreshToken, RefreshToken] | None:
        if raw is None or len(raw) != 43:
            return None
        return await self._refresh_tokens.lock_token_family(token_digest(raw))

    async def rotate_session(self, raw_token: str | None) -> SessionGrant:
        tokens = await self._locked_tokens(raw_token)
        if tokens is None:
            raise Unauthorized("Invalid refresh session")

        root, presented = tokens
        now = utcnow()
        if root.revoked_at is not None or root.expires_at <= now:
            raise Unauthorized("Invalid refresh session")
        if presented.used_at is not None:
            self._refresh_tokens.revoke(root, now)
            await self._transaction.commit()
            raise Unauthorized("Invalid refresh session")

        raw, digest = new_opaque_token()
        self._refresh_tokens.mark_used(presented, now)
        user_id, expires_at = root.user_id, root.expires_at
        self._refresh_tokens.add_refresh_token(
            digest=digest,
            root_digest=root.digest,
            user_id=user_id,
            expires_at=expires_at,
        )
        await self._transaction.commit()
        return SessionGrant(
            user_id, issue_access_token(user_id, self._settings), raw, expires_at - now
        )

    async def end_session(self, raw_token: str | None) -> None:
        tokens = await self._locked_tokens(raw_token)
        if tokens is not None:
            self._refresh_tokens.revoke(tokens[0], utcnow())
            await self._transaction.commit()

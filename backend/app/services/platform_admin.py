from asyncio import to_thread
from uuid import UUID

from app.core.errors import Conflict
from app.repositories.platform_admin import PlatformAdminRepository
from app.repositories.users import UserRepository
from app.schemas.auth import Credentials
from app.utils.security import hash_password


class PlatformAdminProvisioner:
    def __init__(self, admins: PlatformAdminRepository, users: UserRepository) -> None:
        self._admins = admins
        self._users = users

    async def create(self, credentials: Credentials) -> UUID:
        """Stage a new account and role together in the caller's transaction."""
        if await self._admins.current_user_id() is not None:
            raise Conflict("A platform administrator already exists")
        password_hash = await to_thread(hash_password, credentials.password.get_secret_value())
        user = await self._users.add_user(credentials.email.lower(), password_hash)
        if user is None:
            raise Conflict("That email is already registered. Choose a new admin login.")
        if not await self._admins.claim(user.id):
            raise Conflict("A platform administrator already exists")
        return user.id

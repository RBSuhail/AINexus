from json import dumps, loads
from uuid import UUID

from cryptography.fernet import Fernet, InvalidToken
from pydantic import SecretStr

from app.core.errors import Unavailable
from app.core.provider_config import ProviderName


class ProviderCipher:
    def __init__(self, master_key: SecretStr | None) -> None:
        try:
            self._fernet = Fernet(master_key.get_secret_value()) if master_key else None
        except ValueError:
            self._fernet = None

    @property
    def available(self) -> bool:
        return self._fernet is not None

    def encrypt(self, organization_id: UUID, provider: ProviderName, key: SecretStr) -> bytes:
        if self._fernet is None:
            raise Unavailable("Provider credential encryption is unavailable")
        payload = dumps([str(organization_id), provider.value, key.get_secret_value()])
        return self._fernet.encrypt(payload.encode())

    def decrypt(
        self, organization_id: UUID, provider: ProviderName, ciphertext: bytes
    ) -> SecretStr:
        if self._fernet is None:
            raise Unavailable("Provider credential encryption is unavailable")
        try:
            organization, name, key = loads(self._fernet.decrypt(ciphertext))
        except (InvalidToken, ValueError, TypeError):
            raise Unavailable("Provider credential could not be decrypted") from None
        if (
            organization != str(organization_id)
            or name != provider.value
            or not isinstance(key, str)
        ):
            raise Unavailable("Provider credential could not be decrypted")
        return SecretStr(key)

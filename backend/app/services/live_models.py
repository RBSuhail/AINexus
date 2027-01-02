from collections.abc import Callable

from pydantic import SecretStr

from app.core.chat import ChatProvider, ResolvedModel
from app.core.errors import NotFound, Unavailable
from app.core.model_catalog import configured_models
from app.core.provider_config import GatewayPrincipal, ProviderName
from app.database.transaction import Transaction
from app.providers.anthropic import AnthropicChatProvider
from app.providers.gemini import GeminiChatProvider
from app.providers.groq import GroqChatProvider
from app.providers.openai import OpenAIChatProvider
from app.providers.transport import ProviderTransport
from app.repositories.provider_configs import ProviderConfigRepository
from app.utils.provider_credentials import ProviderCipher

ADAPTERS: dict[ProviderName, Callable[[ProviderTransport, str, SecretStr], ChatProvider]] = {
    ProviderName.OPENAI: OpenAIChatProvider,
    ProviderName.ANTHROPIC: AnthropicChatProvider,
    ProviderName.GEMINI: GeminiChatProvider,
    ProviderName.GROQ: GroqChatProvider,
}


class LiveModelService:
    def __init__(
        self,
        providers: ProviderConfigRepository,
        cipher: ProviderCipher,
        transport: ProviderTransport | None,
        transaction: Transaction,
    ) -> None:
        self._providers = providers
        self._cipher = cipher
        self._transport = transport
        self._transaction = transaction

    async def list_models(self, principal: GatewayPrincipal) -> list[tuple[str, str, int]]:
        if not self._cipher.available or self._transport is None:
            return []
        return [
            (f"{row.provider}/{model}", row.provider, int(row.updated_at.timestamp()))
            for row in await self._providers.list_enabled(principal)
            for model in configured_models(
                row.provider, row.model, row.include_catalog_models, row.selected_models
            )
        ]

    async def resolve(self, alias: str, principal: GatewayPrincipal) -> ResolvedModel:
        prefix, _, model = alias.partition("/")
        if not model:
            raise NotFound("Model not found")
        try:
            provider = ProviderName(prefix)
        except ValueError:
            raise NotFound("Model not found") from None

        row = await self._providers.find_enabled(principal, provider, model)
        if row is None:
            raise NotFound("Model not found")
        if self._transport is None:
            raise Unavailable("Live provider transport is unavailable")
        key = self._cipher.decrypt(principal.organization_id, provider, row.encrypted_key)
        revision = row.updated_at.isoformat()
        # Release the read transaction before contacting the provider.
        await self._transaction.rollback()
        return ResolvedModel(ADAPTERS[provider](self._transport, model, key), revision)

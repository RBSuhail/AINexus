from collections.abc import Mapping

from app.core.chat import ChatProvider, ResolvedModel
from app.core.errors import NotFound
from app.core.provider_config import GatewayPrincipal
from app.services.live_models import LiveModelService


class ModelRegistry:
    def __init__(
        self, builtins: Mapping[str, ChatProvider], live: LiveModelService | None = None
    ) -> None:
        self._builtins = builtins
        self._live = live

    async def list_models(self, principal: GatewayPrincipal) -> list[tuple[str, str, int]]:
        models = [(model, "ai-nexus", 0) for model in self._builtins]
        if self._live is not None:
            models.extend(await self._live.list_models(principal))
        return models

    async def resolve(self, model: str, principal: GatewayPrincipal) -> ResolvedModel:
        provider = self._builtins.get(model)
        if provider is not None:
            return ResolvedModel(provider, "builtin-v1")
        if self._live is None:
            raise NotFound("Model not found")
        return await self._live.resolve(model, principal)

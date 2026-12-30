from collections.abc import Mapping
from contextlib import aclosing
from uuid import uuid4

from app.core.chat import ChatProvider, ChatRequest, ChatResult, ChatRun
from app.core.errors import NotFound, Unavailable
from app.core.provider_config import GatewayPrincipal
from app.services.live_models import LiveModelService
from app.utils.time import utcnow


class ChatService:
    def __init__(
        self, providers: Mapping[str, ChatProvider], live: LiveModelService | None = None
    ) -> None:
        self._providers = providers
        self._live = live

    async def list_models(self, principal: GatewayPrincipal) -> list[tuple[str, str, int]]:
        models = [(model, "ai-nexus", 0) for model in self._providers]
        if self._live is not None:
            models.extend(await self._live.list_models(principal))
        return models

    async def start(self, request: ChatRequest, principal: GatewayPrincipal) -> ChatRun:
        provider = self._providers.get(request.model)
        if provider is None:
            if self._live is None:
                raise NotFound("Model not found")
            provider = await self._live.resolve(request.model, principal)
        return ChatRun(
            id=f"chatcmpl-{uuid4().hex}",
            created=int(utcnow().timestamp()),
            model=request.model,
            events=provider.stream(request),
        )

    async def complete(self, run: ChatRun) -> ChatResult:
        content: list[str] = []
        async with aclosing(run.events):
            async for event in run.events:
                if event.content is not None:
                    content.append(event.content)
                if event.finish_reason is not None:
                    return ChatResult("".join(content), event.finish_reason, event.usage)
        raise Unavailable("Provider ended before completing the response")

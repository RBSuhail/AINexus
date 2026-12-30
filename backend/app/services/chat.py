from collections.abc import AsyncGenerator, Mapping
from contextlib import aclosing
from dataclasses import replace
from uuid import uuid4

from app.core.chat import ChatDelta, ChatProvider, ChatRequest, ChatResult, ChatRun
from app.core.errors import NotFound, Unauthorized, Unavailable, UpstreamFailure
from app.core.provider_config import GatewayPrincipal
from app.repositories.routing import RoutingRepository
from app.services.gateway_limits import GatewayRateLimiter
from app.services.live_models import LiveModelService
from app.services.routing import AUTO_MODEL
from app.utils.time import utcnow


class ChatService:
    def __init__(
        self,
        providers: Mapping[str, ChatProvider],
        live: LiveModelService | None = None,
        routing: RoutingRepository | None = None,
        limiter: GatewayRateLimiter | None = None,
    ) -> None:
        self._providers = providers
        self._live = live
        self._routing = routing
        self._limiter = limiter

    async def list_models(self, principal: GatewayPrincipal) -> list[tuple[str, str, int]]:
        models = [(model, "ai-nexus", 0) for model in self._providers]
        if self._live is not None:
            models.extend(await self._live.list_models(principal))
        project = await self._routing.for_key(principal) if self._routing else None
        if project and any(model == project.primary_model for model, _, _ in models):
            models.append((AUTO_MODEL, "ai-nexus", 0))
        return models

    async def _resolve(self, model: str, principal: GatewayPrincipal) -> ChatProvider:
        provider = self._providers.get(model)
        if provider is not None:
            return provider
        if self._live is None:
            raise NotFound("Model not found")
        return await self._live.resolve(model, principal)

    async def start(self, request: ChatRequest, principal: GatewayPrincipal) -> ChatRun:
        project = await self._routing.for_key(principal) if self._routing else None
        if self._routing is not None and project is None:
            raise Unauthorized("Invalid API key")
        limit = project.requests_per_minute if project else None
        primary = request.model
        fallback = None
        if primary == AUTO_MODEL:
            if project is None or project.primary_model is None:
                raise NotFound("Project routing is not configured")
            primary, fallback = project.primary_model, project.fallback_model

        provider = await self._resolve(primary, principal)
        events = provider.stream(replace(request, model=primary))
        if fallback is not None:
            try:
                backup = await self._resolve(fallback, principal)
            except (NotFound, Unavailable):
                # A provider can be disabled or its credentials rotated after policy setup.
                pass
            else:
                events = _try_fallback(events, backup, replace(request, model=fallback))

        if self._limiter is not None:
            await self._limiter.acquire(principal, limit)
        return ChatRun(
            id=f"chatcmpl-{uuid4().hex}",
            created=int(utcnow().timestamp()),
            model=request.model,
            events=events,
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


async def _try_fallback(
    primary: AsyncGenerator[ChatDelta, None], backup: ChatProvider, request: ChatRequest
) -> AsyncGenerator[ChatDelta, None]:
    started = False
    try:
        async with aclosing(primary):
            async for event in primary:
                started = True
                yield event
    except UpstreamFailure as exc:
        if started or not exc.retryable:
            raise
        async with aclosing(backup.stream(request)) as events:
            async for event in events:
                yield event

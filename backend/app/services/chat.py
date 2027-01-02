from collections.abc import AsyncGenerator, Callable
from contextlib import aclosing
from dataclasses import replace
from typing import Literal
from uuid import uuid4

from app.core.chat import ChatDelta, ChatProvider, ChatRequest, ChatResult, ChatRun
from app.core.errors import NotFound, Unauthorized, Unavailable, UpstreamFailure
from app.core.provider_config import GatewayPrincipal
from app.database.transaction import Transaction
from app.repositories.routing import RoutingRepository
from app.services.gateway_limits import GatewayRateLimiter
from app.services.gateway_usage import GatewayUsage
from app.services.model_registry import ModelRegistry
from app.services.response_cache import ResponseCache
from app.services.routing import AUTO_MODEL
from app.utils.time import utcnow


class ChatService:
    def __init__(
        self,
        models: ModelRegistry,
        routing: RoutingRepository | None = None,
        limiter: GatewayRateLimiter | None = None,
        cache: ResponseCache | None = None,
        usage: GatewayUsage | None = None,
        transaction: Transaction | None = None,
    ) -> None:
        self._models = models
        self._routing = routing
        self._limiter = limiter
        self._cache = cache
        self._usage = usage
        self._transaction = transaction

    async def list_models(self, principal: GatewayPrincipal) -> list[tuple[str, str, int]]:
        models = await self._models.list_models(principal)
        project = await self._routing.for_key(principal) if self._routing else None
        if project and any(model == project.primary_model for model, _, _ in models):
            models.append((AUTO_MODEL, "ai-nexus", 0))
        return models

    async def start(
        self, request: ChatRequest, principal: GatewayPrincipal, *, use_cache: bool = True
    ) -> ChatRun:
        project = await self._routing.for_key(principal) if self._routing else None
        if self._routing is not None and project is None:
            raise Unauthorized("Invalid API key")
        limit = project.requests_per_minute if project else None
        ttl = project.cache_ttl_seconds if project else None
        cache_version = project.cache_version if project else None
        primary = request.model
        fallback = None
        if primary == AUTO_MODEL:
            if project is None or project.primary_model is None:
                raise NotFound("Project routing is not configured")
            primary, fallback = project.primary_model, project.fallback_model

        model = await self._models.resolve(primary, principal)
        primary_request = replace(request, model=primary)
        backup = None
        if fallback is not None:
            try:
                backup = await self._models.resolve(fallback, principal)
            except (NotFound, Unavailable):
                # A provider can be disabled or its credentials rotated after policy setup.
                pass

        if self._transaction is not None:
            await self._transaction.rollback()

        if self._limiter is not None:
            await self._limiter.acquire(principal, limit)

        request_id = f"chatcmpl-{uuid4().hex}"
        cache_status: Literal["HIT", "MISS"] | None = None
        cache_key = None
        cached = None
        if (
            use_cache
            and self._cache is not None
            and ttl
            and cache_version
            and request.model != AUTO_MODEL
        ):
            cache_key = self._cache.key(principal, cache_version, model.revision, primary_request)
            cached = await self._cache.get(cache_key)
            cache_status = "HIT" if cached is not None else "MISS"

        if self._usage is not None:
            await self._usage.start(request_id, principal, request.model, cached is not None)

        if cached is not None:
            events = cached.replay()
        else:

            def attempt(
                provider: ChatProvider, data: ChatRequest, number: int
            ) -> AsyncGenerator[ChatDelta, None]:
                events = provider.stream(data)
                if self._usage is not None:
                    return self._usage.track_attempt(
                        events, request_id, principal, data.model, number
                    )
                return events

            events = attempt(model.provider, primary_request, 1)
            if backup is not None and fallback is not None:
                backup_provider, backup_request = backup.provider, replace(request, model=fallback)
                events = _try_fallback(events, lambda: attempt(backup_provider, backup_request, 2))
            else:
                events = _try_fallback(
                    events, lambda: attempt(model.provider, primary_request, 2), connect_only=True
                )
            if self._cache is not None and cache_key and ttl:
                events = self._cache.capture(events, cache_key, ttl)

        if self._usage is not None:
            events = self._usage.track_request(events, request_id)
        return ChatRun(
            id=request_id,
            created=int(utcnow().timestamp()),
            model=request.model,
            events=events,
            cache_status=cache_status,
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
    primary: AsyncGenerator[ChatDelta, None],
    backup: Callable[[], AsyncGenerator[ChatDelta, None]],
    *,
    connect_only: bool = False,
) -> AsyncGenerator[ChatDelta, None]:
    started = False
    try:
        async with aclosing(primary):
            async for event in primary:
                started = True
                yield event
    except UpstreamFailure as exc:
        if started or not (exc.connection_failed if connect_only else exc.retryable):
            raise
        async with aclosing(backup()) as events:
            async for event in events:
                yield event

from collections.abc import AsyncGenerator
from contextlib import aclosing
from hashlib import sha256
from json import dumps
from uuid import UUID

from pydantic import BaseModel, Field, ValidationError
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.chat import ChatDelta, ChatRequest, FinishReason, Usage
from app.core.provider_config import GatewayPrincipal

MAX_CACHE_BYTES = 65_536


class CachedResponse(BaseModel):
    content: str = Field(repr=False)
    finish_reason: FinishReason
    usage: Usage | None

    async def replay(self) -> AsyncGenerator[ChatDelta, None]:
        if self.content:
            yield ChatDelta(content=self.content)
        yield ChatDelta(finish_reason=self.finish_reason, usage=self.usage)


class ResponseCache:
    def __init__(self, redis: Redis) -> None:
        self._redis = redis

    @staticmethod
    def key(principal: GatewayPrincipal, version: UUID, revision: str, request: ChatRequest) -> str:
        payload = dumps(
            [
                revision,
                request.model,
                request.max_tokens,
                [(message.role, message.content) for message in request.messages],
            ],
            ensure_ascii=True,
            separators=(",", ":"),
        )
        digest = sha256(payload.encode()).hexdigest()
        return (
            f"ai-nexus:chat-cache:v1:{principal.organization_id}:{principal.project_id}:"
            f"{principal.key_id}:{version}:{digest}"
        )

    async def get(self, key: str) -> CachedResponse | None:
        try:
            raw = await self._redis.get(key)
            if raw is not None and len(raw) <= MAX_CACHE_BYTES:
                return CachedResponse.model_validate_json(raw)
        except (RedisError, ValidationError):
            pass
        return None

    async def capture(
        self, events: AsyncGenerator[ChatDelta, None], key: str, ttl: int
    ) -> AsyncGenerator[ChatDelta, None]:
        content: list[str] = []
        size = 0
        async with aclosing(events):
            async for event in events:
                if event.content is not None and size <= MAX_CACHE_BYTES:
                    size += len(event.content.encode(errors="surrogatepass"))
                    if size <= MAX_CACHE_BYTES:
                        content.append(event.content)
                if event.finish_reason in {"stop", "length"} and size <= MAX_CACHE_BYTES:
                    result = CachedResponse(
                        content="".join(content),
                        finish_reason=event.finish_reason,
                        usage=event.usage,
                    )
                    payload = dumps(result.model_dump(), separators=(",", ":")).encode()
                    if len(payload) <= MAX_CACHE_BYTES:
                        try:
                            await self._redis.set(key, payload, ex=ttl, nx=True)
                        except RedisError:
                            pass
                yield event

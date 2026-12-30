import math

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.errors import GatewayThrottled, Unavailable
from app.core.provider_config import GatewayPrincipal

# Check and increment in one operation. The first request starts the project window.
TAKE_SLOT = """
local count = tonumber(redis.call('GET', KEYS[1]) or '0')
if count >= tonumber(ARGV[1]) then
    return redis.call('PTTL', KEYS[1])
end
if count == 0 then
    redis.call('SET', KEYS[1], 1, 'PX', 60000)
else
    redis.call('INCR', KEYS[1])
end
return -3
"""


class GatewayRateLimiter:
    def __init__(self, client: Redis | None, limit: int) -> None:
        self._client = client
        self._limit = limit

    async def acquire(self, principal: GatewayPrincipal, override: int | None = None) -> None:
        limit = self._limit if override is None else override
        if not limit:
            return
        if self._client is None:
            raise Unavailable("Gateway rate limiter is unavailable")

        key = f"ai-nexus:chat-limit:{principal.organization_id}:{principal.project_id}"
        try:
            result = await self._client.eval(TAKE_SLOT, 1, key, limit)
        except RedisError:
            raise Unavailable("Gateway rate limiter is unavailable") from None
        if result == -3:
            return
        if not isinstance(result, int) or result < 0:
            raise Unavailable("Gateway rate limiter is unavailable")
        raise GatewayThrottled(max(1, math.ceil(result / 1000)))

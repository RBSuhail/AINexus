from collections.abc import AsyncGenerator, Mapping
from json import JSONDecodeError, loads
from typing import Any

import httpx

from app.core.errors import UpstreamFailure

QUOTA_CODES = {
    "insufficient_quota",
    "api_key_spend_limit_exceeded",
    "organization_usage_limit_exceeded",
    "billing_hard_limit_reached",
}
MAX_ERROR_BODY_SIZE = 4096
STATUS_ERRORS = {
    400: (
        "The provider rejected the request. Check the configured model and request settings.",
        "upstream_invalid_request",
    ),
    401: (
        "The provider rejected the saved API key. Check the key in Live providers.",
        "upstream_authentication_failed",
    ),
    403: (
        "The provider denied access. Check the model and the API key’s project permissions.",
        "upstream_access_denied",
    ),
    404: (
        "The provider could not find the configured model or grant access to it.",
        "upstream_model_unavailable",
    ),
    429: (
        "The provider is rate limiting requests. Check the provider project's limits before retrying.",
        "upstream_rate_limited",
    ),
}


class ProviderTransport:
    def __init__(self, client: httpx.AsyncClient) -> None:
        self._client = client

    async def events(
        self,
        url: str,
        headers: Mapping[str, str],
        payload: dict[str, Any],
    ) -> AsyncGenerator[dict[str, Any] | None, None]:
        try:
            async with self._client.stream(
                "POST",
                url,
                headers=headers,
                json=payload,
                follow_redirects=False,
            ) as response:
                if not response.is_success:
                    raise await _response_failure(response)
                if response.headers.get("content-type", "").split(";", 1)[0] != "text/event-stream":
                    raise UpstreamFailure()

                data: list[str] = []
                async for line in response.aiter_lines():
                    if line.startswith("data:"):
                        data.append(line[5:].lstrip(" "))
                    if not line and data:
                        event = "\n".join(data)
                        data.clear()
                        if event == "[DONE]":
                            yield None
                            return
                        decoded = loads(event)
                        if not isinstance(decoded, dict):
                            raise UpstreamFailure()
                        yield decoded
                if data:
                    event = "\n".join(data)
                    if event == "[DONE]":
                        yield None
                        return
                    decoded = loads(event)
                    if not isinstance(decoded, dict):
                        raise UpstreamFailure()
                    yield decoded
                yield None
        except httpx.TimeoutException as exc:
            raise UpstreamFailure(
                "The provider timed out.",
                "upstream_timeout",
                retryable=True,
                connection_failed=isinstance(exc, httpx.ConnectTimeout),
            ) from None
        except httpx.NetworkError as exc:
            raise UpstreamFailure(
                "The gateway could not connect to the provider.",
                "upstream_connection_failed",
                retryable=True,
                connection_failed=isinstance(exc, httpx.ConnectError),
            ) from None
        except (httpx.HTTPError, JSONDecodeError):
            raise UpstreamFailure() from None


async def _response_failure(response: httpx.Response) -> UpstreamFailure:
    if response.status_code == 402 or (
        response.status_code in {400, 403, 429} and await _has_quota_error(response)
    ):
        return UpstreamFailure(
            "The provider reported an API quota or billing limit. Check the provider project's billing and usage limits.",
            "upstream_quota_exceeded",
            retryable=True,
        )
    details = STATUS_ERRORS.get(response.status_code)
    if details:
        return UpstreamFailure(*details, retryable=response.status_code == 429)
    return UpstreamFailure(retryable=response.status_code >= 500)


async def _has_quota_error(response: httpx.Response) -> bool:
    # Read only enough to classify the error. Provider messages can contain sensitive data.
    body = bytearray()
    try:
        async for chunk in response.aiter_bytes(chunk_size=MAX_ERROR_BODY_SIZE):
            if len(body) + len(chunk) > MAX_ERROR_BODY_SIZE:
                return False
            body.extend(chunk)
        decoded = loads(body)
    except (ValueError, httpx.HTTPError):
        return False

    error = decoded.get("error") if isinstance(decoded, dict) else None
    if not isinstance(error, dict):
        return False
    return any(
        isinstance(field, str) and field in QUOTA_CODES
        for field in (error.get("code"), error.get("type"))
    )

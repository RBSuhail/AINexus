from collections.abc import AsyncGenerator
from contextlib import aclosing

from pydantic import SecretStr

from app.core.chat import ChatDelta, ChatRequest, FinishReason, Usage
from app.core.errors import InvalidChatRequest, UpstreamFailure
from app.providers.transport import ProviderTransport

ANTHROPIC_MESSAGES_URL = "https://api.anthropic.com/v1/messages"
DEFAULT_MAX_TOKENS = 512

STOP_REASONS: dict[str, FinishReason] = {
    "end_turn": "stop",
    "stop_sequence": "stop",
    "max_tokens": "length",
    "model_context_window_exceeded": "length",
    "refusal": "content_filter",
}


class AnthropicChatProvider:
    def __init__(self, transport: ProviderTransport, model: str, key: SecretStr) -> None:
        self._transport = transport
        self._model = model
        self._key = key

    async def stream(self, request: ChatRequest) -> AsyncGenerator[ChatDelta, None]:
        system = []
        messages: list[dict[str, str]] = []
        for message in request.messages:
            if message.role in {"system", "developer"}:
                if messages:
                    raise InvalidChatRequest(
                        "Anthropic requires instructions before conversation messages"
                    )
                system.append(message.content)
            else:
                if not message.content.strip():
                    raise InvalidChatRequest("Anthropic requires non-empty conversation messages")
                messages.append({"role": message.role, "content": message.content})
        if not messages or messages[0]["role"] != "user":
            raise InvalidChatRequest(
                "Anthropic requires a conversation starting with a user message"
            )

        headers = {"x-api-key": self._key.get_secret_value(), "anthropic-version": "2023-06-01"}
        payload = {
            "model": self._model,
            "messages": messages,
            "max_tokens": request.max_tokens or DEFAULT_MAX_TOKENS,
            "stream": True,
        }
        if system:
            payload["system"] = "\n\n".join(system)

        finish_reason: FinishReason | None = None
        counts: dict[str, int] = {}
        async with aclosing(
            self._transport.events(ANTHROPIC_MESSAGES_URL, headers, payload)
        ) as events:
            async for event in events:
                if event is None or event.get("type") == "error":
                    raise UpstreamFailure()
                event_type = event.get("type")
                if event_type == "content_block_delta":
                    delta = event.get("delta")
                    if isinstance(delta, dict) and delta.get("type") == "text_delta":
                        text = delta.get("text")
                        if isinstance(text, str) and text:
                            yield ChatDelta(content=text)

                if event_type == "message_start" and isinstance(event.get("message"), dict):
                    _merge_usage(counts, event["message"].get("usage"))
                elif event_type == "message_delta":
                    _merge_usage(counts, event.get("usage"))
                    delta = event.get("delta")
                    if isinstance(delta, dict) and isinstance(delta.get("stop_reason"), str):
                        finish_reason = STOP_REASONS.get(delta["stop_reason"])
                elif event_type == "message_stop":
                    if finish_reason is None:
                        raise UpstreamFailure()
                    prompt_tokens = sum(
                        counts.get(name, 0)
                        for name in (
                            "input_tokens",
                            "cache_creation_input_tokens",
                            "cache_read_input_tokens",
                        )
                    )
                    usage = (
                        Usage(prompt_tokens, counts["output_tokens"])
                        if "output_tokens" in counts
                        else None
                    )
                    yield ChatDelta(finish_reason=finish_reason, usage=usage)
                    return
        raise UpstreamFailure()


def _merge_usage(counts: dict[str, int], usage: object) -> None:
    if isinstance(usage, dict):
        for name, value in usage.items():
            if isinstance(name, str) and type(value) is int:
                counts[name] = value

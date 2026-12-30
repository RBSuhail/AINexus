from collections.abc import AsyncGenerator
from contextlib import aclosing

from pydantic import SecretStr

from app.core.chat import ChatDelta, ChatRequest, FinishReason, Usage
from app.core.errors import UpstreamFailure
from app.providers.transport import ProviderTransport

OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions"
DEFAULT_MAX_TOKENS = 512


class OpenAIChatProvider:
    chat_url = OPENAI_CHAT_URL

    def __init__(self, transport: ProviderTransport, model: str, key: SecretStr) -> None:
        self._transport = transport
        self._model = model
        self._key = key

    async def stream(self, request: ChatRequest) -> AsyncGenerator[ChatDelta, None]:
        headers = {"Authorization": f"Bearer {self._key.get_secret_value()}"}
        payload = {
            "model": self._model,
            "messages": [
                {"role": message.role, "content": message.content} for message in request.messages
            ],
            "stream": True,
            "stream_options": {"include_usage": True},
            "max_completion_tokens": request.max_tokens or DEFAULT_MAX_TOKENS,
        }
        finish_reason: FinishReason | None = None
        usage = None
        async with aclosing(self._transport.events(self.chat_url, headers, payload)) as events:
            async for event in events:
                if event is None:
                    if finish_reason is None:
                        raise UpstreamFailure()
                    yield ChatDelta(finish_reason=finish_reason, usage=usage)
                    return
                if "error" in event:
                    raise UpstreamFailure()
                counts = event.get("usage")
                if isinstance(counts, dict):
                    prompt, output = counts.get("prompt_tokens"), counts.get("completion_tokens")
                    if type(prompt) is int and type(output) is int:
                        usage = Usage(prompt, output)
                choices = event.get("choices")
                if choices is None:
                    continue
                if not isinstance(choices, list):
                    raise UpstreamFailure()
                for choice in choices:
                    if not isinstance(choice, dict) or choice.get("index") != 0:
                        continue
                    delta = choice.get("delta")
                    if isinstance(delta, dict):
                        content = delta.get("content")
                        if isinstance(content, str) and content:
                            yield ChatDelta(content=content)
                    reason = choice.get("finish_reason")
                    if reason is None:
                        continue
                    if reason == "stop":
                        finish_reason = "stop"
                    elif reason == "length":
                        finish_reason = "length"
                    elif reason == "content_filter":
                        finish_reason = "content_filter"
                    else:
                        raise UpstreamFailure()
        raise UpstreamFailure()

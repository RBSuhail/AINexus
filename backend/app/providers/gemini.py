from collections.abc import AsyncGenerator
from contextlib import aclosing
from urllib.parse import quote

from pydantic import SecretStr

from app.core.chat import ChatDelta, ChatRequest, FinishReason, Usage
from app.core.errors import UpstreamFailure
from app.providers.transport import ProviderTransport

GEMINI_GENERATE_URL = "https://generativelanguage.googleapis.com/v1beta/models"
DEFAULT_MAX_TOKENS = 512
CONTENT_FILTER_REASONS = {
    "SAFETY",
    "RECITATION",
    "BLOCKLIST",
    "PROHIBITED_CONTENT",
    "SPII",
    "IMAGE_SAFETY",
    "IMAGE_PROHIBITED_CONTENT",
    "IMAGE_RECITATION",
}


class GeminiChatProvider:
    def __init__(self, transport: ProviderTransport, model: str, key: SecretStr) -> None:
        self._transport = transport
        self._model = model
        self._key = key

    async def stream(self, request: ChatRequest) -> AsyncGenerator[ChatDelta, None]:
        instructions: list[str] = []
        contents: list[dict[str, object]] = []
        for message in request.messages:
            if message.role in {"system", "developer"}:
                instructions.append(message.content)
            else:
                contents.append(
                    {
                        "role": "model" if message.role == "assistant" else "user",
                        "parts": [{"text": message.content}],
                    }
                )
        if not contents:
            raise UpstreamFailure(
                "Gemini requires at least one user or assistant message.", "invalid_request"
            )

        model = quote(self._model, safe="")
        url = f"{GEMINI_GENERATE_URL}/{model}:streamGenerateContent?alt=sse"
        headers = {"x-goog-api-key": self._key.get_secret_value()}
        payload: dict[str, object] = {
            "contents": contents,
            "generationConfig": {"maxOutputTokens": request.max_tokens or DEFAULT_MAX_TOKENS},
        }
        if instructions:
            payload["systemInstruction"] = {"parts": [{"text": "\n\n".join(instructions)}]}

        finish_reason: FinishReason | None = None
        usage: Usage | None = None
        async with aclosing(self._transport.events(url, headers, payload)) as events:
            async for event in events:
                if event is None:
                    if finish_reason is None:
                        raise UpstreamFailure()
                    yield ChatDelta(finish_reason=finish_reason, usage=usage)
                    return

                metadata = event.get("usageMetadata")
                if isinstance(metadata, dict):
                    prompt = metadata.get("promptTokenCount")
                    completion = metadata.get("candidatesTokenCount")
                    thoughts = metadata.get("thoughtsTokenCount", 0)
                    if type(prompt) is int and type(completion) is int and type(thoughts) is int:
                        usage = Usage(prompt, completion + thoughts)

                candidates = event.get("candidates")
                if candidates is None:
                    feedback = event.get("promptFeedback")
                    if isinstance(feedback, dict) and feedback.get("blockReason"):
                        finish_reason = "content_filter"
                        continue
                    raise UpstreamFailure()
                if not isinstance(candidates, list):
                    raise UpstreamFailure()
                if not candidates:
                    continue
                candidate = candidates[0]
                if not isinstance(candidate, dict):
                    raise UpstreamFailure()
                content = candidate.get("content")
                if isinstance(content, dict):
                    parts = content.get("parts")
                    if not isinstance(parts, list):
                        raise UpstreamFailure()
                    for part in parts:
                        if isinstance(part, dict):
                            text = part.get("text")
                            if isinstance(text, str) and text:
                                yield ChatDelta(content=text)

                reason = candidate.get("finishReason")
                if reason == "STOP":
                    finish_reason = "stop"
                elif reason == "MAX_TOKENS":
                    finish_reason = "length"
                elif isinstance(reason, str) and reason in CONTENT_FILTER_REASONS:
                    finish_reason = "content_filter"

        raise UpstreamFailure()

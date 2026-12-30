from collections.abc import AsyncIterator
from contextlib import aclosing
from json import dumps
from typing import Any

from fastapi.responses import StreamingResponse
from starlette.types import Send

from app.core.chat import ChatDelta, ChatResult, ChatRun, Usage
from app.core.errors import UpstreamFailure
from app.http.errors import gateway_error_body
from app.schemas.chat import AssistantMessage, ChatCompletion, CompletionChoice, CompletionUsage


def _usage(usage: Usage) -> CompletionUsage:
    return CompletionUsage(
        prompt_tokens=usage.prompt_tokens,
        completion_tokens=usage.completion_tokens,
        total_tokens=usage.prompt_tokens + usage.completion_tokens,
    )


def chat_response(run: ChatRun, result: ChatResult) -> ChatCompletion:
    return ChatCompletion(
        id=run.id,
        created=run.created,
        model=run.model,
        choices=[
            CompletionChoice(
                message=AssistantMessage(content=result.content),
                finish_reason=result.finish_reason,
            )
        ],
        usage=_usage(result.usage) if result.usage else None,
    )


async def _frames(run: ChatRun, event: ChatDelta, include_usage: bool) -> AsyncIterator[str]:
    common = {
        "id": run.id,
        "created": run.created,
        "model": run.model,
        "object": "chat.completion.chunk",
    }
    if include_usage:
        common["usage"] = None

    def chunk(delta: dict[str, str], finish_reason: str | None = None) -> str:
        choice = {"index": 0, "delta": delta, "finish_reason": finish_reason}
        return f"data: {dumps({**common, 'choices': [choice]})}\n\n"

    yield chunk({"role": "assistant"})
    while True:
        if event.content is not None:
            yield chunk({"content": event.content})
        if event.finish_reason is not None:
            yield chunk({}, event.finish_reason)
            if include_usage and event.usage is not None:
                usage_frame: dict[str, Any] = {
                    **common,
                    "choices": [],
                    "usage": _usage(event.usage).model_dump(),
                }
                yield f"data: {dumps(usage_frame)}\n\n"
            yield "data: [DONE]\n\n"
            return
        try:
            event = await anext(run.events)
        except (StopAsyncIteration, UpstreamFailure) as exc:
            failure = exc if isinstance(exc, UpstreamFailure) else UpstreamFailure()
            error = gateway_error_body(502, str(failure), failure.code)
            yield f"data: {dumps(error)}\n\n"
            return


class ChatStreamingResponse(StreamingResponse):
    def __init__(self, run: ChatRun, include_usage: bool) -> None:
        super().__init__(
            iter(()),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
        )
        self.run = run
        self.include_usage = include_usage

    async def stream_response(self, send: Send) -> None:
        # Surface provider connection failures before sending the HTTP response headers.
        async with aclosing(self.run.events):
            try:
                first = await anext(self.run.events)
            except StopAsyncIteration:
                raise UpstreamFailure() from None
            self.body_iterator = _frames(self.run, first, self.include_usage)
            await super().stream_response(send)


def chat_stream(run: ChatRun, include_usage: bool) -> StreamingResponse:
    return ChatStreamingResponse(run, include_usage)

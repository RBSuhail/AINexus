import re
from collections.abc import AsyncGenerator

from app.core.chat import ChatDelta, ChatRequest, Usage

MOCK_MODEL = "nexus-mock"
TOKENS = re.compile(r"\s*\S+")
DEFAULT_OUTPUT_LIMIT = 1024


class MockChatProvider:
    async def stream(self, request: ChatRequest) -> AsyncGenerator[ChatDelta, None]:
        messages = request.messages
        prompt = next(
            (message.content for message in reversed(messages) if message.role == "user"),
            messages[-1].content,
        )
        output = TOKENS.findall(f"Mock response: {prompt}")
        limit = request.max_tokens or DEFAULT_OUTPUT_LIMIT
        visible = output[:limit]
        for start in range(0, len(visible), 8):
            yield ChatDelta(content="".join(visible[start : start + 8]))
        yield ChatDelta(
            finish_reason="length" if len(output) > limit else "stop",
            usage=Usage(
                prompt_tokens=sum(len(TOKENS.findall(message.content)) for message in messages),
                completion_tokens=len(visible),
            ),
        )

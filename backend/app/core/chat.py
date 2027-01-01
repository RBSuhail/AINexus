from collections.abc import AsyncGenerator
from dataclasses import dataclass, field
from typing import Literal, Protocol

type MessageRole = Literal["developer", "system", "user", "assistant"]
type FinishReason = Literal["stop", "length", "content_filter"]


@dataclass(frozen=True, slots=True)
class ChatMessage:
    role: MessageRole
    content: str = field(repr=False)


@dataclass(frozen=True, slots=True)
class ChatRequest:
    model: str
    messages: tuple[ChatMessage, ...] = field(repr=False)
    max_tokens: int | None


@dataclass(frozen=True, slots=True)
class Usage:
    prompt_tokens: int
    completion_tokens: int


@dataclass(frozen=True, slots=True)
class ChatDelta:
    content: str | None = field(default=None, repr=False)
    finish_reason: FinishReason | None = None
    usage: Usage | None = None


class ChatProvider(Protocol):
    def stream(self, request: ChatRequest) -> AsyncGenerator[ChatDelta, None]: ...


@dataclass(frozen=True, slots=True)
class ResolvedModel:
    provider: ChatProvider
    revision: str


@dataclass(frozen=True, slots=True)
class ChatRun:
    id: str
    created: int
    model: str
    events: AsyncGenerator[ChatDelta, None]
    cache_status: Literal["HIT", "MISS"] | None = None


@dataclass(frozen=True, slots=True)
class ChatResult:
    content: str = field(repr=False)
    finish_reason: FinishReason
    usage: Usage | None

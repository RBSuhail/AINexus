from typing import Literal, Self

from pydantic import model_validator
from sqlmodel import Field, SQLModel

from app.core.chat import ChatMessage, ChatRequest, FinishReason, MessageRole


class ChatMessageIn(SQLModel, extra="forbid", hide_input_in_errors=True):
    role: MessageRole
    content: str = Field(max_length=8192, repr=False)


class StreamOptions(SQLModel, extra="forbid"):
    include_usage: bool = False


class ChatCompletionCreate(SQLModel, extra="forbid", hide_input_in_errors=True):
    model: str = Field(min_length=1, max_length=120)
    messages: list[ChatMessageIn] = Field(min_length=1, max_length=64, repr=False)
    stream: bool = False
    max_completion_tokens: int | None = Field(default=None, ge=1, le=4096)
    max_tokens: int | None = Field(default=None, ge=1, le=4096)
    stream_options: StreamOptions | None = None

    @model_validator(mode="after")
    def validate_options(self) -> Self:
        if self.max_tokens is not None and self.max_completion_tokens is not None:
            raise ValueError("Specify only one output limit")
        if self.stream_options is not None and not self.stream:
            raise ValueError("Stream options require streaming")
        if sum(len(message.content) for message in self.messages) > 65536:
            raise ValueError("Total message length exceeds the limit")
        return self

    def to_request(self) -> ChatRequest:
        return ChatRequest(
            model=self.model,
            messages=tuple(ChatMessage(message.role, message.content) for message in self.messages),
            max_tokens=self.max_completion_tokens or self.max_tokens,
        )


class CompletionUsage(SQLModel):
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int


class AssistantMessage(SQLModel):
    role: Literal["assistant"] = "assistant"
    content: str = Field(repr=False)


class CompletionChoice(SQLModel):
    index: int = 0
    message: AssistantMessage
    finish_reason: FinishReason


class ChatCompletion(SQLModel):
    id: str
    created: int
    model: str
    object: Literal["chat.completion"] = "chat.completion"
    choices: list[CompletionChoice]
    usage: CompletionUsage | None


class GatewayModel(SQLModel):
    id: str
    created: int
    owned_by: str
    object: Literal["model"] = "model"


class GatewayModels(SQLModel):
    data: list[GatewayModel]
    object: Literal["list"] = "list"

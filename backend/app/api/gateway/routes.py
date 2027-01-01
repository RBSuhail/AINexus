from fastapi import APIRouter, Response
from fastapi.responses import StreamingResponse

from app.dependencies.gateway import Chat
from app.http.chat import chat_response, chat_stream
from app.http.gateway_auth import GatewayKey
from app.schemas.chat import ChatCompletion, ChatCompletionCreate, GatewayModel, GatewayModels

router = APIRouter(prefix="/v1")


@router.get("/models", response_model=GatewayModels)
async def list_models(principal: GatewayKey, chat: Chat, response: Response) -> GatewayModels:
    models = await chat.list_models(principal)
    response.headers["Cache-Control"] = "no-store"
    return GatewayModels(
        data=[
            GatewayModel(id=model, owned_by=owner, created=created)
            for model, owner, created in models
        ]
    )


@router.post(
    "/chat/completions",
    response_model=ChatCompletion,
    responses={200: {"content": {"text/event-stream": {}}}},
)
async def create_chat_completion(
    data: ChatCompletionCreate,
    principal: GatewayKey,
    chat: Chat,
    response: Response,
) -> ChatCompletion | StreamingResponse:
    run = await chat.start(data.to_request(), principal)
    if data.stream:
        stream = chat_stream(run, bool(data.stream_options and data.stream_options.include_usage))
        if run.cache_status:
            stream.headers["X-Nexus-Cache"] = run.cache_status
        return stream
    response.headers["Cache-Control"] = "no-store"
    if run.cache_status:
        response.headers["X-Nexus-Cache"] = run.cache_status
    return chat_response(run, await chat.complete(run))

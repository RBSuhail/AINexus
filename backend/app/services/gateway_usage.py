from collections.abc import AsyncGenerator, Callable
from contextlib import AbstractAsyncContextManager, aclosing
from decimal import Decimal

from anyio import CancelScope
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.accounting import estimate_cost, month_start
from app.core.chat import ChatDelta, Usage
from app.core.errors import (
    BudgetExceeded,
    InvalidChatRequest,
    PriceRequired,
    Unavailable,
    UpstreamFailure,
)
from app.core.provider_config import GatewayPrincipal
from app.models.usage import GatewayRequest, ProviderAttempt
from app.providers.mock import MOCK_MODEL
from app.repositories.usage import UsageRepository
from app.utils.time import utcnow

type UsageSessions = Callable[[], AbstractAsyncContextManager[AsyncSession]]


def error_code(exc: BaseException) -> str:
    if isinstance(exc, UpstreamFailure):
        return exc.code
    if isinstance(exc, BudgetExceeded):
        return "budget_exceeded"
    if isinstance(exc, PriceRequired):
        return "model_price_required"
    if isinstance(exc, InvalidChatRequest):
        return "invalid_request"
    return "gateway_error"


def _valid_usage(usage: Usage | None) -> Usage | None:
    # Treat malformed upstream counts as unknown usage.
    if usage is not None and all(
        0 <= count <= 1_000_000_000 for count in (usage.prompt_tokens, usage.completion_tokens)
    ):
        return usage
    return None


class GatewayUsage:
    def __init__(self, sessions: UsageSessions) -> None:
        self._sessions = sessions

    async def start(
        self, request_id: str, principal: GatewayPrincipal, model: str, cached: bool
    ) -> None:
        try:
            async with self._sessions() as session:
                UsageRepository(session).add(
                    GatewayRequest(
                        id=request_id,
                        organization_id=principal.organization_id,
                        project_id=principal.project_id,
                        model=model,
                        cached=cached,
                        started_at=utcnow(),
                        status="running",
                    )
                )
                await session.commit()
        except SQLAlchemyError:
            raise Unavailable("Gateway accounting is unavailable") from None

    async def reserve(
        self, request_id: str, principal: GatewayPrincipal, model: str, number: int
    ) -> None:
        try:
            async with self._sessions() as session:
                repo = UsageRepository(session)
                free = model == MOCK_MODEL
                charge = Decimal(0) if free else None
                price_id = None
                if not free:
                    # Serializes the spend check, price changes, and reservation across workers.
                    org = await repo.organization(principal.organization_id, lock=True)
                    if org is None:
                        raise Unavailable("Gateway accounting organization is unavailable")
                    now = utcnow()
                    price = await repo.price(org.id, model)
                    if price is not None:
                        charge, price_id = price.reservation_usd, price.id
                    if org.monthly_budget_usd is not None:
                        if charge is None:
                            raise PriceRequired("Configure a model price before using this model")
                        used = await repo.month_charges(org.id, month_start(now))
                        if used + charge > org.monthly_budget_usd:
                            raise BudgetExceeded(
                                "The organization monthly gateway budget is exhausted"
                            )
                else:
                    now = utcnow()
                repo.add(
                    ProviderAttempt(
                        request_id=request_id,
                        number=number,
                        model=model,
                        started_at=now,
                        organization_id=principal.organization_id,
                        project_id=principal.project_id,
                        status="running",
                        price_id=price_id,
                        budget_charge_usd=charge,
                    )
                )
                await session.commit()
        except SQLAlchemyError:
            raise Unavailable("Gateway accounting is unavailable") from None

    async def _finish_attempt(
        self,
        request_id: str,
        number: int,
        status: str,
        usage: Usage | None = None,
        failure: BaseException | None = None,
    ) -> None:
        try:
            async with self._sessions() as session:
                repo = UsageRepository(session)
                row = await repo.attempt(request_id, number)
                if row is None:
                    return
                usage = _valid_usage(usage)
                if usage is not None:
                    row.input_tokens, row.output_tokens = usage.prompt_tokens, usage.completion_tokens
                if row.price_id is not None:
                    await repo.organization(row.organization_id, lock=True)
                if (
                    row.model == MOCK_MODEL
                    or isinstance(failure, InvalidChatRequest)
                    or (isinstance(failure, UpstreamFailure) and failure.connection_failed)
                ):
                    row.estimated_usd = Decimal(0)
                elif usage is not None and row.price_id is not None:
                    price = await repo.price_version(row.price_id)
                    if (
                        price is not None
                        and usage.prompt_tokens >= 0
                        and usage.completion_tokens >= 0
                    ):
                        row.estimated_usd = estimate_cost(
                            usage, price.input_per_million, price.output_per_million
                        )
                if row.estimated_usd is not None:
                    row.budget_charge_usd = row.estimated_usd
                row.status, row.finished_at = status, utcnow()
                row.error_code = error_code(failure) if failure else None
                await session.commit()
        except SQLAlchemyError:
            # The persisted reservation remains in place when settlement cannot be recorded.
            pass

    async def track_attempt(
        self,
        events: AsyncGenerator[ChatDelta, None],
        request_id: str,
        principal: GatewayPrincipal,
        model: str,
        number: int,
    ) -> AsyncGenerator[ChatDelta, None]:
        usage = None
        status = "cancelled"
        failure = None
        async with aclosing(events):
            await self.reserve(request_id, principal, model, number)
            try:
                async for event in events:
                    if event.finish_reason is not None:
                        status, usage = "completed", event.usage
                    yield event
                if status == "cancelled":
                    raise UpstreamFailure()
            except Exception as exc:
                status, failure = "failed", exc
                raise
            finally:
                with CancelScope(shield=True):
                    await self._finish_attempt(request_id, number, status, usage, failure)

    async def track_request(
        self, events: AsyncGenerator[ChatDelta, None], request_id: str
    ) -> AsyncGenerator[ChatDelta, None]:
        status = "cancelled"
        usage = None
        failure = None
        try:
            async with aclosing(events):
                async for event in events:
                    if event.finish_reason is not None:
                        status, usage = "completed", event.usage
                    yield event
                if status == "cancelled":
                    raise UpstreamFailure()
        except Exception as exc:
            status, failure = "failed", exc
            raise
        finally:
            with CancelScope(shield=True):
                await self._finish_request(request_id, status, usage, failure)

    async def _finish_request(
        self,
        request_id: str,
        status: str,
        usage: Usage | None,
        failure: BaseException | None,
    ) -> None:
        try:
            async with self._sessions() as session:
                row = await UsageRepository(session).request(request_id)
                if row is None:
                    return
                row.status, row.finished_at = status, utcnow()
                row.error_code = error_code(failure) if failure else None
                usage = _valid_usage(usage)
                if usage is not None:
                    row.input_tokens, row.output_tokens = usage.prompt_tokens, usage.completion_tokens
                await session.commit()
        except SQLAlchemyError:
            pass

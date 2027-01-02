from collections import defaultdict
from datetime import timedelta
from decimal import Decimal
from uuid import UUID, uuid4

from app.core.accounting import month_start
from app.core.errors import Conflict, NotFound
from app.core.model_catalog import configured_models
from app.core.roles import KEY_MANAGERS
from app.database.transaction import Transaction
from app.models.organization import Organization
from app.models.usage import GatewayRequest, ModelPrice, ProviderAttempt
from app.repositories.provider_configs import ProviderConfigRepository
from app.repositories.usage import UsageRepository
from app.schemas.usage import (
    AttemptOut,
    BillingOut,
    DailyUsage,
    ModelPriceOut,
    ModelPriceSave,
    RequestOut,
    TracePage,
    TraceQuery,
    UsageSummary,
)
from app.services.organizations import OrganizationService
from app.utils.time import utcnow


class UsageService:
    def __init__(
        self,
        repository: UsageRepository,
        providers: ProviderConfigRepository,
        organizations: OrganizationService,
        transaction: Transaction,
    ) -> None:
        self._repository = repository
        self._providers = providers
        self._organizations = organizations
        self._transaction = transaction

    async def _organization(
        self, organization_id: UUID, user_id: UUID, *, lock: bool = False
    ) -> Organization:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=KEY_MANAGERS
        )
        organization = await self._repository.organization(
            organization_id, user_id=user_id, lock=lock
        )
        if organization is None:
            raise NotFound("Organization not found")
        return organization

    async def billing(self, organization_id: UUID, user_id: UUID) -> BillingOut:
        organization = await self._organization(organization_id, user_id)
        return BillingOut(
            monthly_budget_usd=organization.monthly_budget_usd,
            reserved_and_charged_usd=await self._repository.month_charges(
                organization_id, month_start(utcnow())
            ),
            prices=[
                ModelPriceOut.model_validate(row)
                for row in await self._repository.prices(organization_id, user_id)
            ],
        )

    async def set_budget(
        self, organization_id: UUID, user_id: UUID, budget: Decimal | None
    ) -> None:
        organization = await self._organization(organization_id, user_id, lock=True)
        organization.monthly_budget_usd = budget
        await self._transaction.commit()

    async def add_price(
        self, organization_id: UUID, user_id: UUID, price: ModelPriceSave
    ) -> ModelPriceOut:
        await self._organization(organization_id, user_id, lock=True)
        configs = await self._providers.list_configs(organization_id, user_id)
        if price.model not in {
            f"{row.provider}/{model}"
            for row in configs
            for model in configured_models(
                row.provider, row.model, row.include_catalog_models, row.selected_models
            )
        }:
            raise Conflict("Choose a model configured for this organization")
        row = ModelPrice(
            id=uuid4(),
            organization_id=organization_id,
            created_at=utcnow(),
            model=price.model,
            input_per_million=price.input_per_million,
            output_per_million=price.output_per_million,
            reservation_usd=price.reservation_usd,
        )
        self._repository.add(row)
        await self._transaction.commit()
        return ModelPriceOut.model_validate(row)

    @staticmethod
    def _trace_rows(
        requests: list[GatewayRequest], attempts: list[ProviderAttempt]
    ) -> list[RequestOut]:
        by_request: dict[str, list[AttemptOut]] = defaultdict(list)
        for attempt in attempts:
            by_request[attempt.request_id].append(AttemptOut.model_validate(attempt))
        return [
            RequestOut.model_validate(row, update={"attempts": by_request[row.id]})
            for row in requests
        ]

    async def traces(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, query: TraceQuery
    ) -> TracePage:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=KEY_MANAGERS
        )
        if not await self._repository.can_read_project(organization_id, project_id, user_id):
            raise NotFound("Project not found")
        requests, attempts, total = await self._repository.traces(
            organization_id,
            project_id,
            user_id,
            utcnow() - timedelta(days=query.days),
            offset=(query.page - 1) * query.page_size,
            limit=query.page_size,
            search=query.search.strip(),
            status=query.status,
        )
        return TracePage(items=self._trace_rows(requests, attempts), total=total)

    async def project(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, days: int
    ) -> UsageSummary:
        await self._organizations.require_membership(
            organization_id, user_id, allowed_roles=KEY_MANAGERS
        )
        now = utcnow()
        since = now - timedelta(days=days)
        result = await self._repository.project_summary(organization_id, project_id, user_id, since)
        if result is None:
            raise NotFound("Project not found")
        totals, attempt_totals, requests, attempts, daily = result
        counts = {row.day: row.requests for row in daily}
        calendar_days = [since.date() + timedelta(days=offset) for offset in range(days + 1)]
        return UsageSummary(
            requests=totals[0],
            completed=totals[1],
            failed=totals[2],
            cache_hits=totals[3],
            input_tokens=totals[4],
            output_tokens=totals[5],
            estimated_usd=attempt_totals[0],
            attempts_without_estimate=attempt_totals[1],
            daily=[DailyUsage(day=day, requests=counts.get(day, 0)) for day in calendar_days],
            recent_requests=self._trace_rows(requests, attempts),
        )

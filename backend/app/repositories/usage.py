from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Date, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.core.roles import KEY_MANAGERS
from app.models.organization import Membership, Organization
from app.models.project import Project
from app.models.usage import GatewayRequest, ModelPrice, ProviderAttempt


class UsageRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    @staticmethod
    def _managed(organization_id: UUID, user_id: UUID):
        return select(col(Membership.organization_id)).where(
            col(Membership.organization_id) == organization_id,
            col(Membership.user_id) == user_id,
            col(Membership.role).in_(KEY_MANAGERS),
        )

    async def organization(
        self, organization_id: UUID, *, user_id: UUID | None = None, lock: bool = False
    ) -> Organization | None:
        query = select(Organization).where(col(Organization.id) == organization_id)
        if user_id is not None:
            query = query.where(col(Organization.id).in_(self._managed(organization_id, user_id)))
        if lock:
            query = query.with_for_update(key_share=True)
        return await self._session.scalar(query)

    async def month_charges(self, organization_id: UUID, start: datetime) -> Decimal:
        total = await self._session.scalar(
            select(func.sum(col(ProviderAttempt.budget_charge_usd))).where(
                col(ProviderAttempt.organization_id) == organization_id,
                col(ProviderAttempt.started_at) >= start,
            )
        )
        return total if total is not None else Decimal(0)

    async def price(self, organization_id: UUID, model: str) -> ModelPrice | None:
        return await self._session.scalar(
            select(ModelPrice)
            .where(
                col(ModelPrice.organization_id) == organization_id, col(ModelPrice.model) == model
            )
            .order_by(col(ModelPrice.created_at).desc(), col(ModelPrice.id).desc())
            .limit(1)
        )

    async def prices(self, organization_id: UUID, user_id: UUID) -> list[ModelPrice]:
        ranked = (
            select(
                col(ModelPrice.id),
                func.row_number()
                .over(
                    partition_by=col(ModelPrice.model),
                    order_by=(col(ModelPrice.created_at).desc(), col(ModelPrice.id).desc()),
                )
                .label("position"),
            )
            .where(col(ModelPrice.organization_id).in_(self._managed(organization_id, user_id)))
            .subquery()
        )
        rows = await self._session.scalars(
            select(ModelPrice)
            .join(ranked, col(ModelPrice.id) == ranked.c.id)
            .where(ranked.c.position == 1)
            .order_by(col(ModelPrice.model))
        )
        return list(rows)

    def add(self, row: GatewayRequest | ProviderAttempt | ModelPrice) -> None:
        self._session.add(row)

    async def request(self, request_id: str) -> GatewayRequest | None:
        return await self._session.get(GatewayRequest, request_id)

    async def attempt(self, request_id: str, number: int) -> ProviderAttempt | None:
        return await self._session.get(ProviderAttempt, (request_id, number))

    async def price_version(self, price_id: UUID) -> ModelPrice | None:
        return await self._session.get(ModelPrice, price_id)

    async def can_read_project(
        self, organization_id: UUID, project_id: UUID, user_id: UUID
    ) -> bool:
        return (
            await self._session.scalar(
                select(col(Project.id)).where(
                    col(Project.id) == project_id,
                    col(Project.organization_id).in_(self._managed(organization_id, user_id)),
                )
            )
            is not None
        )

    async def _attempts(
        self, scope, project_id: UUID, requests: list[GatewayRequest]
    ) -> list[ProviderAttempt]:
        if not requests:
            return []
        return list(
            await self._session.scalars(
                select(ProviderAttempt)
                .where(
                    col(ProviderAttempt.organization_id).in_(scope),
                    col(ProviderAttempt.project_id) == project_id,
                    col(ProviderAttempt.request_id).in_([row.id for row in requests]),
                )
                .order_by(col(ProviderAttempt.request_id), col(ProviderAttempt.number))
            )
        )

    async def traces(
        self,
        organization_id: UUID,
        project_id: UUID,
        user_id: UUID,
        since: datetime,
        *,
        offset: int,
        limit: int,
        search: str,
        status: str | None,
    ) -> tuple[list[GatewayRequest], list[ProviderAttempt], int]:
        scope = self._managed(organization_id, user_id)
        criteria = [
            col(GatewayRequest.organization_id).in_(scope),
            col(GatewayRequest.project_id) == project_id,
            col(GatewayRequest.started_at) >= since,
        ]
        if status is not None:
            criteria.append(col(GatewayRequest.status) == status)
        if search:
            criteria.append(
                or_(
                    col(GatewayRequest.id).icontains(search, autoescape=True),
                    col(GatewayRequest.model).icontains(search, autoescape=True),
                )
            )
        total = await self._session.scalar(
            select(func.count()).select_from(GatewayRequest).where(*criteria)
        )
        requests = list(
            await self._session.scalars(
                select(GatewayRequest)
                .where(*criteria)
                .order_by(col(GatewayRequest.started_at).desc(), col(GatewayRequest.id).desc())
                .offset(offset)
                .limit(limit)
            )
        )
        return requests, await self._attempts(scope, project_id, requests), total or 0

    async def project_summary(
        self, organization_id: UUID, project_id: UUID, user_id: UUID, since: datetime
    ):
        if not await self.can_read_project(organization_id, project_id, user_id):
            return None
        scope = self._managed(organization_id, user_id)
        filters = (
            col(GatewayRequest.organization_id).in_(scope),
            col(GatewayRequest.project_id) == project_id,
            col(GatewayRequest.started_at) >= since,
        )
        totals = (
            await self._session.execute(
                select(
                    func.count(),
                    func.count().filter(col(GatewayRequest.status) == "completed"),
                    func.count().filter(col(GatewayRequest.status) == "failed"),
                    func.count().filter(col(GatewayRequest.cached).is_(True)),
                    func.coalesce(func.sum(col(GatewayRequest.input_tokens)), 0),
                    func.coalesce(func.sum(col(GatewayRequest.output_tokens)), 0),
                ).where(*filters)
            )
        ).one()
        attempt_totals = (
            await self._session.execute(
                select(
                    func.coalesce(func.sum(col(ProviderAttempt.estimated_usd)), 0),
                    func.count().filter(
                        col(ProviderAttempt.estimated_usd).is_(None),
                        col(ProviderAttempt.model) != "nexus-mock",
                    ),
                ).where(
                    col(ProviderAttempt.organization_id).in_(scope),
                    col(ProviderAttempt.project_id) == project_id,
                    col(ProviderAttempt.started_at) >= since,
                )
            )
        ).one()
        requests = list(
            await self._session.scalars(
                select(GatewayRequest)
                .where(*filters)
                .order_by(col(GatewayRequest.started_at).desc(), col(GatewayRequest.id).desc())
                .limit(25)
            )
        )
        attempts = await self._attempts(scope, project_id, requests)
        utc_date = cast(func.timezone("UTC", col(GatewayRequest.started_at)), Date)
        daily = (
            await self._session.execute(
                select(utc_date.label("day"), func.count().label("requests"))
                .where(*filters)
                .group_by(utc_date)
                .order_by(utc_date)
            )
        ).all()
        return totals, attempt_totals, requests, attempts, daily

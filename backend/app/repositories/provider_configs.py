from datetime import datetime
from uuid import UUID

from sqlalchemy import Select, literal, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.core.provider_config import GatewayPrincipal, ProviderName
from app.core.roles import PROVIDER_MANAGERS
from app.models.api_key import ApiKey
from app.models.organization import Membership
from app.models.provider_config import ProviderConfig


class ProviderConfigRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    @staticmethod
    def _manageable_scope(organization_id: UUID, user_id: UUID) -> Select[UUID]:
        return select(col(Membership.organization_id)).where(
            col(Membership.organization_id) == organization_id,
            col(Membership.user_id) == user_id,
            col(Membership.role).in_(PROVIDER_MANAGERS),
        )

    async def list_configs(self, organization_id: UUID, user_id: UUID) -> list[ProviderConfig]:
        result = await self._session.scalars(
            select(ProviderConfig)
            .where(
                col(ProviderConfig.organization_id).in_(
                    self._manageable_scope(organization_id, user_id)
                )
            )
            .order_by(col(ProviderConfig.provider))
        )
        return list(result)

    async def save(
        self,
        organization_id: UUID,
        user_id: UUID,
        provider: ProviderName,
        *,
        model: str,
        enabled: bool,
        encrypted_key: bytes | None,
        now: datetime,
    ) -> ProviderConfig | None:
        scope = self._manageable_scope(organization_id, user_id)
        if encrypted_key is None:
            update_statement = (
                update(ProviderConfig)
                .where(
                    col(ProviderConfig.organization_id).in_(scope),
                    col(ProviderConfig.provider) == provider,
                )
                .values(model=model, enabled=enabled, updated_at=now)
                .returning(ProviderConfig)
            )
            return await self._session.scalar(update_statement)

        values = scope.add_columns(
            literal(provider.value),
            literal(model),
            literal(enabled),
            literal(encrypted_key),
            literal(now),
        )
        statement = (
            insert(ProviderConfig)
            .from_select(
                ["organization_id", "provider", "model", "enabled", "encrypted_key", "updated_at"],
                values,
            )
            .on_conflict_do_update(
                index_elements=[col(ProviderConfig.organization_id), col(ProviderConfig.provider)],
                set_={
                    "model": model,
                    "enabled": enabled,
                    "encrypted_key": encrypted_key,
                    "updated_at": now,
                },
            )
            .returning(ProviderConfig)
        )
        return await self._session.scalar(statement)

    @staticmethod
    def _enabled_for(principal: GatewayPrincipal) -> Select[ProviderConfig]:
        return (
            select(ProviderConfig)
            .join(ApiKey, col(ApiKey.organization_id) == col(ProviderConfig.organization_id))
            .where(
                col(ApiKey.id) == principal.key_id,
                col(ApiKey.organization_id) == principal.organization_id,
                col(ApiKey.revoked_at).is_(None),
                col(ProviderConfig.enabled).is_(True),
            )
        )

    async def list_enabled(self, principal: GatewayPrincipal) -> list[ProviderConfig]:
        result = await self._session.scalars(
            self._enabled_for(principal).order_by(col(ProviderConfig.provider))
        )
        return list(result)

    async def find_enabled(
        self,
        principal: GatewayPrincipal,
        provider: ProviderName,
        model: str,
    ) -> ProviderConfig | None:
        return await self._session.scalar(
            self._enabled_for(principal).where(
                col(ProviderConfig.provider) == provider,
                col(ProviderConfig.model) == model,
            )
        )

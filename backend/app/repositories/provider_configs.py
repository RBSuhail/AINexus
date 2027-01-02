from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import Select, case, literal, select, update
from sqlalchemy.dialects.postgresql import JSONB, insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col

from app.core.model_catalog import configured_models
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
        include_catalog_models: bool | None = None,
        selected_models: list[str] | None = None,
    ) -> ProviderConfig | None:
        scope = self._manageable_scope(organization_id, user_id)
        changes: dict[str, Any] = {"model": model, "enabled": enabled, "updated_at": now}
        if include_catalog_models is not None:
            changes["include_catalog_models"] = include_catalog_models
        if selected_models is not None or include_catalog_models is not None:
            changes["selected_models"] = selected_models
        else:
            # Legacy clients can replace their primary model without changing catalog selections.
            old_selection = col(ProviderConfig.selected_models)
            changes["selected_models"] = case(
                (col(ProviderConfig.model) != model, None), else_=old_selection
            )
        if encrypted_key is None:
            update_statement = (
                update(ProviderConfig)
                .where(
                    col(ProviderConfig.organization_id).in_(scope),
                    col(ProviderConfig.provider) == provider,
                )
                .values(**changes)
                .returning(ProviderConfig)
            )
            return await self._session.scalar(update_statement)

        values = scope.add_columns(
            literal(provider.value),
            literal(model),
            literal(enabled),
            literal(encrypted_key),
            literal(now),
            literal(bool(include_catalog_models)),
            literal(selected_models, type_=JSONB(none_as_null=True)),
        )
        statement = (
            insert(ProviderConfig)
            .from_select(
                [
                    "organization_id",
                    "provider",
                    "model",
                    "enabled",
                    "encrypted_key",
                    "updated_at",
                    "include_catalog_models",
                    "selected_models",
                ],
                values,
            )
            .on_conflict_do_update(
                index_elements=[col(ProviderConfig.organization_id), col(ProviderConfig.provider)],
                set_={
                    **changes,
                    "encrypted_key": encrypted_key,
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
        row = await self._session.scalar(
            self._enabled_for(principal).where(col(ProviderConfig.provider) == provider)
        )
        if row is not None and model in configured_models(
            row.provider, row.model, row.include_catalog_models, row.selected_models
        ):
            return row
        return None

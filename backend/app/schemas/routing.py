from typing import Self

from pydantic import StrictInt, model_validator
from sqlmodel import Field, SQLModel


class RoutingPolicy(SQLModel, extra="forbid"):
    primary_model: str | None = Field(default=None, min_length=1, max_length=120)
    fallback_model: str | None = Field(default=None, min_length=1, max_length=120)


class RoutingPolicyOut(RoutingPolicy):
    requests_per_minute: int = Field(ge=0)
    rate_limit_override: int | None
    default_requests_per_minute: int = Field(ge=0)
    cache_ttl_seconds: int = Field(ge=0, le=3600)


class CacheSettingsSave(SQLModel, extra="forbid"):
    ttl_seconds: StrictInt = Field(ge=0, le=3600)


class RateLimitSave(SQLModel, extra="forbid"):
    requests_per_minute: StrictInt | None = Field(ge=0, le=2_147_483_647)


class RoutingPolicySave(RoutingPolicy):
    @model_validator(mode="after")
    def validate_models(self) -> Self:
        if self.fallback_model is not None and (
            self.primary_model is None or self.primary_model == self.fallback_model
        ):
            raise ValueError("Choose a primary model and a different fallback model")
        return self

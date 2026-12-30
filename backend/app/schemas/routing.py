from typing import Self

from pydantic import model_validator
from sqlmodel import Field, SQLModel


class RoutingPolicy(SQLModel, extra="forbid"):
    primary_model: str | None = Field(default=None, min_length=1, max_length=120)
    fallback_model: str | None = Field(default=None, min_length=1, max_length=120)


class RoutingPolicySave(RoutingPolicy):
    @model_validator(mode="after")
    def validate_models(self) -> Self:
        if self.fallback_model is not None and (
            self.primary_model is None or self.primary_model == self.fallback_model
        ):
            raise ValueError("Choose a primary model and a different fallback model")
        return self

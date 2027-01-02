import re
from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import SecretStr, StringConstraints, computed_field, field_validator
from sqlmodel import Field, SQLModel

from app.core.model_catalog import configured_models
from app.core.provider_config import ProviderName


class ProviderConfigSave(SQLModel, extra="forbid", hide_input_in_errors=True):
    model: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True,
            min_length=1,
            max_length=100,
            pattern=r"^[A-Za-z0-9][A-Za-z0-9_./:-]*$",
        ),
    ]
    enabled: bool = False
    include_catalog_models: bool | None = None
    selected_models: (
        list[Annotated[str, StringConstraints(min_length=1, max_length=100)]] | None
    ) = Field(default=None, max_length=16)
    api_key: SecretStr | None = Field(default=None, repr=False)

    @field_validator("api_key")
    @classmethod
    def validate_key(cls, key: SecretStr | None) -> SecretStr | None:
        if key is not None and re.fullmatch(r"[!-~]{8,1024}", key.get_secret_value()) is None:
            raise ValueError("API key must contain 8 to 1024 printable characters without spaces")
        return key


class ProviderConfigOut(SQLModel):
    provider: ProviderName
    model: str
    enabled: bool
    updated_at: datetime
    include_catalog_models: bool = False

    selected_models: list[str] | None = None

    @computed_field
    def gateway_models(self) -> list[str]:
        return [
            f"{self.provider}/{model}"
            for model in configured_models(
                self.provider, self.model, self.include_catalog_models, self.selected_models
            )
        ]


class ProviderModelOut(SQLModel):
    model: str
    input_per_million: Decimal | None
    output_per_million: Decimal | None


class ProviderConfigurations(SQLModel):
    encryption_available: bool
    providers: list[ProviderConfigOut]
    catalog_models: dict[ProviderName, list[str]]
    model_options: dict[ProviderName, list[ProviderModelOut]]

from dataclasses import dataclass
from decimal import Decimal

from app.core.provider_config import ProviderName


@dataclass(frozen=True, slots=True)
class CatalogModel:
    name: str
    input_per_million: Decimal
    output_per_million: Decimal
    reservation_usd: Decimal


def _priced(name: str, input_rate: str, output_rate: str, reservation: str) -> CatalogModel:
    return CatalogModel(name, Decimal(input_rate), Decimal(output_rate), Decimal(reservation))


# Standard text rates in USD per million tokens, checked 2027-01-02.
# Reservations are local budget holds and can be overridden in Billing.
CATALOG: dict[ProviderName, tuple[CatalogModel, ...]] = {
    ProviderName.OPENAI: (
        _priced("gpt-6-luna", "0.10", "0.50", "0.06"),
        _priced("gpt-5.4-mini", "0.75", "4.50", "0.23"),
    ),
    ProviderName.GEMINI: (
        _priced("gemini-3.1-flash-lite", "0.25", "1.50", "0.17"),
        _priced("gemini-3.8-flash", "1.50", "7.50", "0.90"),
    ),
    ProviderName.GROQ: (
        _priced("openai/gpt-oss-20b", "0.17", "0.36", "0.03"),
        _priced("qwen/qwen3.8-27b", "0.80", "4.00", "0.13"),
    ),
}


def configured_models(
    provider: ProviderName, primary: str, include_catalog: bool, selected: list[str] | None = None
) -> tuple[str, ...]:
    if selected is not None:
        return tuple(selected)
    extras = (item.name for item in CATALOG.get(provider, ())) if include_catalog else ()
    return tuple(dict.fromkeys((primary, *extras)))

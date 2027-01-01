from datetime import datetime
from decimal import ROUND_CEILING, Decimal

from app.core.chat import Usage


def month_start(now: datetime) -> datetime:
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def estimate_cost(usage: Usage, input_price: Decimal, output_price: Decimal) -> Decimal:
    cost = (usage.prompt_tokens * input_price + usage.completion_tokens * output_price) / 1_000_000
    return cost.quantize(Decimal("0.000000000001"), rounding=ROUND_CEILING)

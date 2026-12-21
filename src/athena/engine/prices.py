"""List prices, USD per 1M tokens (input, output). Estimates only: every cost priced here is labelled
est. Meta's from dev.meta.ai/docs/pricing-rate-limits (2026-10-24); Anthropic's from its models table
(cached 2026-11-03). Every input token is priced at the input rate: Athena asks for no cache writes,
and a cache read priced that way is estimated high, never low."""

from __future__ import annotations

PRICES: dict[str, tuple[float, float]] = {
    "muse-spark-1.1": (1.25, 4.25),
    "muse-spark-1.2": (1.25, 4.25),
    "muse-spark-1.3": (1.25, 4.25),
    "muse-wonder-1.0": (4.00, 20.00),
    "claude-sonnet-5-5": (2.00, 10.00),
    "claude-opus-5-5": (4.00, 20.00),
    "claude-haiku-5-5": (0.10, 0.50),
}
#: A model priced higher past a prompt length: (input tokens up to which PRICES holds, the rates past it).
LONG: dict[str, tuple[int, tuple[float, float]]] = {
    "claude-haiku-5-5": (100_000, (0.50, 2.50)),
}


def estimate(model: str, input_tokens: int, output_tokens: int) -> float | None:
    """None when the model is unlisted: unpriced, never guessed."""
    row = PRICES.get(model)
    if row is None:
        return None
    if model in LONG and input_tokens > LONG[model][0]:
        row = LONG[model][1]
    return round((input_tokens * row[0] + output_tokens * row[1]) / 1_000_000, 8)

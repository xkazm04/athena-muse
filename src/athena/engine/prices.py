"""List prices, USD per 1M tokens (input, output). Estimates only: every cost priced here is labelled
est. Meta's from dev.meta.ai/docs/pricing-rate-limits (2026-10-24); Anthropic's from its models table
(cached 2026-11-03), and its prompt-cache rates from its pricing page (read 2026-12-21).

Input tokens read from or written to a provider's prompt cache are priced at their own rates where the
list names them (`CACHE`) and the engine reports them (ADR 0062). Elsewhere every input token is priced
at the input rate, as before."""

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
#: A model priced higher past a prompt length, every input token counted, cached ones too: (input
#: tokens up to which PRICES holds, the rates past it).
LONG: dict[str, tuple[int, tuple[float, float]]] = {
    "claude-haiku-5-5": (100_000, (0.50, 2.50)),
}
#: Prompt-cache rates, USD per 1M tokens: (a write, a read). A write is priced at the one-hour rate, the
#: higher of the list's two (a five-minute write is 1.25x the input rate, an hour's 2x). Athena marks no
#: cache breakpoints, so a write is not expected; where one is reported, it does not read low.
CACHE: dict[str, tuple[float, float]] = {
    "claude-sonnet-5-5": (4.00, 0.10),
    "claude-opus-5-5": (8.00, 0.20),
    "claude-haiku-5-5": (0.20, 0.01),
}
#: The cache rates past a LONG model's prompt length; a model with none there prices its cached tokens
#: at its long input rate.
LONG_CACHE: dict[str, tuple[float, float]] = {
    "claude-haiku-5-5": (1.00, 0.05),
}


def estimate(
    model: str, input_tokens: int, output_tokens: int, *, cache_read: int = 0, cache_write: int = 0
) -> float | None:
    """None when the model is unlisted: unpriced, never guessed. `input_tokens` counts every input
    token; `cache_read` and `cache_write` are the parts of it the prompt cache served and wrote."""
    row = PRICES.get(model)
    if row is None:
        return None
    cache = CACHE.get(model)
    if model in LONG and input_tokens > LONG[model][0]:
        row, cache = LONG[model][1], LONG_CACHE.get(model)
    if cache is None:
        return round((input_tokens * row[0] + output_tokens * row[1]) / 1_000_000, 8)
    read, write = max(0, cache_read), max(0, cache_write)
    plain = max(0, input_tokens - read - write)
    usd = plain * row[0] + write * cache[0] + read * cache[1] + output_tokens * row[1]
    return round(usd / 1_000_000, 8)

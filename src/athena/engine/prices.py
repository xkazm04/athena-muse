"""List prices, USD per 1M tokens (input, output). Estimates only: every cost priced here is labelled
est. Meta's from dev.meta.ai/docs/pricing-rate-limits (2026-10-24); Anthropic's from its models table
(cached 2026-11-03; the 5.6 models from the table cached 2026-12-10), and its prompt-cache rates from its
pricing page (read 2026-12-21); OpenAI's from its pricing page, Standard tier, short and long context
(read 2026-12-21, ADR 0095); Fable's from its model page and xAI's from its models page (both read
2026-12-28).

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
    "claude-sonnet-5-6": (2.00, 10.00),
    "claude-opus-5-6": (4.00, 20.00),
    "claude-fable-5-2": (8.00, 40.00),
    # OpenAI, Standard tier, up to 272,000 input tokens (LONG past it)
    "gpt-6.3-astra": (8.00, 40.00),
    "gpt-6.2-astra": (8.00, 40.00),
    "gpt-6-astra": (10.00, 50.00),
    "gpt-6.2-sol": (2.00, 10.00),
    "gpt-6.1-sol": (2.00, 10.00),
    "gpt-6-sol": (2.00, 10.00),
    "gpt-6.1-terra": (1.00, 5.00),
    "gpt-6-luna": (0.10, 0.50),
    # xAI has no engine here: the row is ready for one
    "grok-4.7": (2.00, 6.00),
}
#: A model priced higher past a prompt length, every input token counted, cached ones too: (input
#: tokens up to which PRICES holds, the rates past it).
LONG: dict[str, tuple[int, tuple[float, float]]] = {
    "claude-haiku-5-5": (100_000, (0.50, 2.50)),
    # OpenAI: "Above 272,000 input tokens, Long rates apply to all input and output tokens"
    "gpt-6.3-astra": (272_000, (16.00, 60.00)),
    "gpt-6.2-astra": (272_000, (16.00, 60.00)),
    "gpt-6-astra": (272_000, (20.00, 75.00)),
    "gpt-6.2-sol": (272_000, (4.00, 15.00)),
    "gpt-6.1-sol": (272_000, (4.00, 15.00)),
    "gpt-6-sol": (272_000, (4.00, 15.00)),
    "gpt-6.1-terra": (272_000, (2.00, 7.50)),
    "gpt-6-luna": (272_000, (0.20, 0.75)),
    "grok-4.7": (199_999, (4.00, 12.00)),  # "200k prompt tokens or more"
}
#: Prompt-cache rates, USD per 1M tokens: (a write, a read). A write is priced at the higher of the
#: list's two rates (Anthropic's one-hour write, 2x the input rate over a five-minute write's 1.25x;
#: OpenAI's 12-hour write over its 30-minute one). Athena marks no cache breakpoints, so a write is not
#: expected; where one is reported, it does not read low.
CACHE: dict[str, tuple[float, float]] = {
    "claude-sonnet-5-5": (4.00, 0.10),
    "claude-opus-5-5": (8.00, 0.20),
    "claude-haiku-5-5": (0.20, 0.01),
    "claude-sonnet-5-6": (4.00, 0.10),
    "claude-opus-5-6": (8.00, 0.20),
    "claude-fable-5-2": (16.00, 0.20),
    "gpt-6.3-astra": (20.00, 0.40),
    "gpt-6.2-astra": (20.00, 0.40),
    "gpt-6-astra": (25.00, 1.00),
    "gpt-6.2-sol": (5.00, 0.10),
    "gpt-6.1-sol": (5.00, 0.10),
    "gpt-6-sol": (5.00, 0.20),
    "gpt-6.1-terra": (2.50, 0.05),
    "gpt-6-luna": (0.25, 0.01),
    "grok-4.7": (2.00, 0.50),  # no rate of its own for a write
}
#: The cache rates past a LONG model's prompt length; a model with none there prices its cached tokens
#: at its long input rate.
LONG_CACHE: dict[str, tuple[float, float]] = {
    "claude-haiku-5-5": (1.00, 0.05),
    "gpt-6.3-astra": (40.00, 0.80),
    "gpt-6.2-astra": (40.00, 0.80),
    "gpt-6-astra": (50.00, 2.00),
    "gpt-6.2-sol": (10.00, 0.20),
    "gpt-6.1-sol": (10.00, 0.20),
    "gpt-6-sol": (10.00, 0.40),
    "gpt-6.1-terra": (5.00, 0.10),
    "gpt-6-luna": (0.50, 0.02),
    "grok-4.7": (4.00, 1.00),
}

#: Pictures, USD per 1M tokens: (the words asked with, a picture given along, the picture drawn). OpenAI's
#: Standard tier (developers.openai.com/api/docs/pricing, "Image generation", read 2026-12-28; ADR 0192).
#: Its cached rates hold for the Responses API alone, which Athena does not draw with. A model drawn with once
#: stays listed: the month's limit for pictures counts the calls on these.
PICTURES: dict[str, tuple[float, float, float]] = {"gpt-image-2.6-sunburst": (5.00, 8.00, 30.00)}


def picture(model: str, words: int, given: int, drawn: int) -> float | None:
    """What one picture cost, from its tokens: the words', the given picture's and its own. None when the
    model is unlisted."""
    row = PICTURES.get(model)
    if row is None:
        return None
    return round((words * row[0] + given * row[1] + drawn * row[2]) / 1_000_000, 8)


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

"""What a call costs, in whole millionths of a dollar, always rounded up.

The rates are those of `athena.engine.prices`, which the app shows its estimates by; a test holds the two
together. A model that is not here has no price and is therefore not allowed. A cache write is priced at the
higher of Anthropic's two rates (one hour), as the app does, so a cost never reads low."""

from __future__ import annotations

from dataclasses import dataclass

MILLION = 1_000_000


@dataclass(frozen=True)
class Rates:
    """Micro-dollars for a million tokens."""

    fresh: int
    output: int
    write: int
    read: int


@dataclass(frozen=True)
class Price:
    rates: Rates
    #: Past this many tokens of input, cached ones counted, `long` holds for the whole call.
    long_from: int | None = None
    long: Rates | None = None

    def at(self, input_tokens: int) -> Rates:
        if self.long is not None and self.long_from is not None and input_tokens > self.long_from:
            return self.long
        return self.rates


PRICES: dict[str, Price] = {
    "claude-sonnet-5-6": Price(Rates(2_000_000, 10_000_000, 4_000_000, 100_000)),
    "claude-opus-5-6": Price(Rates(4_000_000, 20_000_000, 8_000_000, 200_000)),
    "claude-haiku-5-5": Price(
        Rates(100_000, 500_000, 200_000, 10_000), 100_000, Rates(500_000, 2_500_000, 1_000_000, 50_000)
    ),
}


@dataclass(frozen=True)
class Used:
    """The tokens of one call: `fresh` came past the cache, `read` and `write` through it."""

    fresh: int = 0
    output: int = 0
    read: int = 0
    write: int = 0


def cost(model: str, used: Used) -> int:
    rates = PRICES[model].at(used.fresh + used.read + used.write)
    parts = (
        used.fresh * rates.fresh
        + used.output * rates.output
        + used.write * rates.write
        + used.read * rates.read
    )
    return -(-parts // MILLION)


def most(model: str, input_tokens: int, output_tokens: int, *, writes: bool) -> int:
    """The most a call can cost whose input is at most `input_tokens`: all of it at the dearest rate it
    can be billed at, which is a cache write's when the call marks something to be cached."""
    rates = PRICES[model].at(input_tokens)
    dearest = max(rates.fresh, rates.write) if writes else rates.fresh
    return -(-(input_tokens * dearest + output_tokens * rates.output) // MILLION)

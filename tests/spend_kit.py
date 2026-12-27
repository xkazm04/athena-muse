"""Engines that cost something, and a project with caps on it."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

from athena.app import Daemon
from athena.engine import EngineError, TextDelta, Usage

#: A reply bound that makes the estimate about $0.43 at muse-spark-1.3's rate ($4.25 per 1M out).
BOUND = 100_000


#: A call that reports this much usage cost $0.395 (est.).
BIG = Usage(input_tokens=10_000, output_tokens=90_000)


class Metered:
    """A Muse API stand-in: paid per token, at a listed rate unless `model` says otherwise."""

    id = "muse"
    simulated = False
    cost_estimated = True

    def __init__(
        self,
        model: str = "muse-spark-1.3",
        usage: Usage | None = BIG,
        rounds: list[list[Any]] | None = None,
        fail: bool = False,
    ) -> None:
        self.model = model
        self.max_tokens = BOUND
        self.usage = usage
        self.rounds = rounds or [[TextDelta("Done.")]]
        self.fail = fail
        self.calls = 0

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.calls += 1
        if self.fail:
            raise EngineError("Meta did not answer in time")
        yield from self.rounds[min(self.calls, len(self.rounds)) - 1]
        if self.usage is not None:
            yield self.usage

    def probe(self) -> dict[str, Any]:
        return {"ok": True}


class OnPlan(Metered):
    """Claude Code on the person's plan: its model has no listed rate, and that never stops it."""

    id = "claude_code"

    def __init__(self) -> None:
        super().__init__(model="sonnet", usage=Usage(1000, 100, cost_usd=0.9))


def studio(daemon: Daemon, **caps: float) -> str:
    space: str = daemon.spaces.create({"name": "Studio"})["id"]
    if caps:
        daemon.spend.set_caps(space, caps)
    return space


def spent_before(daemon: Daemon, space: str, usd: float) -> None:
    daemon.ledger.record(
        surface="turn",
        space_id=space,
        engine="muse",
        model="muse-spark-1.3",
        latency_ms=5,
        ok=True,
        input_tokens=1,
        output_tokens=1,
        cost_usd=usd,
        cost_estimated=True,
    )


def errors(events: list[dict[str, Any]]) -> list[str]:
    return [e["reason"] for e in events if e["type"] == "error"]

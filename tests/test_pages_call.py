"""How a step of making a page asks a model: on the part's own model, inside the run's limits and on the
ledger under the step's own surface. No model is asked here."""

from __future__ import annotations

import threading
from collections.abc import Iterator
from typing import Any

import pytest

from athena.app import Daemon
from athena.calls import READER, WRITER, Call, on_part
from athena.contracts import EngineId
from athena.engine import EngineError, Probe, TextDelta, ToolCall, Usage
from athena.engine.cli import CallLimits, current_limits
from athena.spend import Budget
from pages_kit import project

under: list[CallLimits] = []


class Fake:
    """Answers with the model it was asked on, and keeps the limits it ran inside."""

    simulated = False
    cost_estimated = True

    def __init__(self, id: EngineId = "claude_code", model: str = "haiku") -> None:
        self.id: EngineId = id
        self.model = model

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        under.append(current_limits())
        yield TextDelta(f"{self.model}: {messages[0]['content']} {messages[1]['content']}")
        yield Usage(100, 20, 0.02)

    def probe(self) -> Probe:
        raise AssertionError("nobody asks")


def test_each_part_has_its_model_and_an_engine_without_one_keeps_its_own() -> None:
    fake = Fake()
    assert on_part(fake, "writer").model == WRITER["claude_code"]
    assert on_part(fake, "reader").model == READER["claude_code"]
    assert (on_part(fake, "same"), fake.model) == (fake, "haiku")
    codex = Fake("codex", "its own")
    assert on_part(codex, "writer") is codex


def test_a_step_asks_inside_the_runs_limits_and_is_on_the_ledger_as_itself(daemon: Daemon) -> None:
    space, stop = project(daemon), threading.Event()
    budget = Budget(space)
    call = Call(daemon, space, Fake(), budget, CallLimits(timeout_s=900, cancel=stop))
    assert call.ask("writer", "Write", "the page", "page", "1").text == "sonnet: Write the page"
    assert (under[-1].timeout_s, under[-1].cancel) == (900, stop)
    rows = daemon.store.query("SELECT surface, space_id, model FROM ledger")
    assert [tuple(r) for r in rows] == [("page", space, "sonnet")]
    assert budget.cost_usd == 0.02
    stop.set()
    with pytest.raises(EngineError):
        call.ask("reader", "Read", "it", "page_read")
    assert len(under) == 1

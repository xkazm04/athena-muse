"""How a step of making a page asks a model: on the part's own model, inside the run's limits and on the
ledger under the step's own surface. No model is asked here."""

from __future__ import annotations

import threading

import pytest

from athena.app import Daemon
from athena.calls import READER, WRITER, on_part
from athena.engine import EngineError
from pages_kit import Fake, call, project


def test_each_part_has_its_model_and_an_engine_without_one_keeps_its_own() -> None:
    fake = Fake()
    assert on_part(fake, "writer").model == WRITER["claude_code"]
    assert on_part(fake, "reader").model == READER["claude_code"]
    assert (on_part(fake, "same"), fake.model) == (fake, "haiku")
    codex = Fake("codex", "its own")
    assert on_part(codex, "writer") is codex


def test_a_step_asks_inside_the_runs_limits_and_is_on_the_ledger_as_itself(daemon: Daemon) -> None:
    space, stop, fake = project(daemon), threading.Event(), Fake()
    step = call(daemon, space, fake, stop)
    assert step.ask("writer", "Write", "the page", "page", "1").text == "sonnet: Write\nthe page"
    [(model, _, limits)] = fake.sent
    assert (model, limits.timeout_s, limits.cancel) == ("sonnet", 900, stop)
    rows = daemon.store.query("SELECT surface, space_id, model FROM ledger")
    assert [tuple(r) for r in rows] == [("page", space, "sonnet")]
    assert step.budget.cost_usd == 0.02
    stop.set()
    with pytest.raises(EngineError):
        step.ask("reader", "Read", "it", "page_read")
    assert len(fake.sent) == 1

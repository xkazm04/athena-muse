"""A turn with a price: left early, settled, and what the engine was told."""

from __future__ import annotations

import json
import time
from collections.abc import Callable, Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import turn
from athena.app import Daemon
from athena.engine import TextDelta, ToolCall, Usage

COST = 0.0125


class Paid:
    """A single run, paid per call: its words in three pieces, then what it cost."""

    id = "muse"
    model = "muse-spark-1.3"
    simulated = False
    cost_estimated = False

    def __init__(self, then: Callable[[], None] | None = None) -> None:
        self.calls = 0
        self.then = then

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.calls += 1
        yield TextDelta("Here ")
        if self.then is not None:
            self.then()
        yield TextDelta("is ")
        yield TextDelta("the plan.")
        yield Usage(10, 10, COST)

    def probe(self) -> dict[str, Any]:
        return {"ok": True}


def _use(monkeypatch: pytest.MonkeyPatch, engine: Any) -> None:
    monkeypatch.setattr("athena.engine.for_daemon", lambda *_a, **_k: engine)


def _leave_after_first(client: TestClient, body: dict[str, Any]) -> dict[str, Any]:
    """Asks, reads the turn's first event, and leaves: the stream closed as a window that left closes it."""
    with client.stream("POST", "/run", json=body) as reply:
        assert reply.status_code == 200
        first: dict[str, Any] = json.loads(next(reply.iter_lines()))
    assert first["type"] == "start"
    return first


def _settled(daemon: Daemon, space: str, seconds: float = 60) -> None:
    """Waits for the turn to end on its own, as a window in the tray would."""
    deadline = time.monotonic() + seconds
    while daemon.busy.running(space) and time.monotonic() < deadline:
        time.sleep(0.02)
    assert not daemon.busy.running(space), "the turn's busy hold was never released"


class Says:
    id = "scripted"
    model = "test"
    simulated = True
    cost_estimated = False

    def __init__(self) -> None:
        self.sent: list[list[dict[str, Any]]] = []

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.sent.append([dict(m) for m in messages])
        yield TextDelta("Fine.")

    def probe(self) -> Any:
        return {"ok": True}


def system(daemon: Daemon, space: str = "") -> str:
    """The system text one whole turn sent its engine."""
    engine = Says()
    list(turn.run_turn(daemon, engine, "what next?", space))  # type: ignore[arg-type]
    return str(engine.sent[0][0]["content"])

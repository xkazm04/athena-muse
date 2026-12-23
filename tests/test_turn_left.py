"""A turn whose window left runs to its end and is kept (ADR NEXT-f, needs.md): the window stops reading, the
turn does not. Coming back shows the finished page, its busy hold is released at its end, and each of its
calls is on the ledger once. Stop still stops it: `POST /turns/{id}/stop`."""

from __future__ import annotations

import json
import time
from collections.abc import Callable, Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.engine import EngineError, TextDelta, Usage
from athena.engine.cli import STOPPED, current_limits
from athena.needs import lifecycle
from athena.usage.params import Params
from test_need_threads import TRIP, Threaded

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


def _settled(daemon: Daemon, space: str, seconds: float = 10) -> None:
    """Waits for the turn to end on its own, as a window in the tray would."""
    deadline = time.monotonic() + seconds
    while daemon.busy.running(space) and time.monotonic() < deadline:
        time.sleep(0.02)
    assert not daemon.busy.running(space), "the turn's busy hold was never released"


def test_a_turn_the_window_left_after_its_first_event_is_kept_whole_and_counted_once(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = daemon.spaces.create({"name": "Studio"})["id"]
    engine = Paid()
    _use(monkeypatch, engine)
    first = _leave_after_first(client, {"text": "Plan the week", "space_id": space})
    _settled(daemon, space)

    person, athena = daemon.conversation.list(space)[-2:]
    assert (person["role"], person["text"]) == ("person", "Plan the week")
    assert (athena["role"], athena["text"], athena.get("stopped")) == ("athena", "Here is the plan.", None)
    assert athena["cost_usd"] == pytest.approx(COST)
    [row] = daemon.ledger.page(50, space)["rows"]  # one call, one row, at what it cost
    assert (row["ok"], row["cost_usd"]) == (True, pytest.approx(COST))
    assert daemon.spend.view(space)["spent_usd"] == pytest.approx(COST)
    assert daemon.spend.view(space)["held_usd"] == 0
    assert engine.calls == 1
    assert daemon.turns.running(first["turn_id"]) is None


def test_turn_done_is_published_for_a_turn_the_window_left(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = daemon.spaces.create({"name": "Studio"})["id"]
    _use(monkeypatch, Paid())
    seen: list[dict[str, Any]] = []
    daemon.events.listen(seen.append)
    first = _leave_after_first(client, {"text": "Plan the week", "space_id": space})
    _settled(daemon, space)
    done = [e for e in seen if e.get("type") == "turn_done"]
    assert done == [{"type": "turn_done", "space_id": space, "turn_id": first["turn_id"]}]


def test_a_need_in_threads_the_window_left_is_kept_with_its_parts_and_every_call_once(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    need = lifecycle.start(daemon, TRIP)["id"]
    Params(daemon.settings).set("overview_thread", False)  # its own call is counted in test_overview.py
    engine = Threaded()
    engine.cost = 0.001
    _use(monkeypatch, engine)
    _leave_after_first(client, {"text": TRIP, "space_id": need})
    _settled(daemon, need)

    athena = daemon.conversation.list(need)[-1]
    assert athena["role"] == "athena" and athena["text"] == "Two weeks fit Tokyo, Kyoto and Hakone."
    kinds = sorted(p["kind"] for p in athena["parts"] or [] if p["kind"] in ("outline", "blocks", "shape"))
    assert kinds == ["blocks", "blocks", "outline", "shape"]
    rows = daemon.ledger.page(50, need)["rows"]
    calls = len(engine.sent)  # the outline, two parts and her two rounds
    assert calls == 5 and len(rows) == calls and all(r["ok"] for r in rows)
    assert athena["cost_usd"] == pytest.approx(0.001 * calls)
    assert sum(r.get("cost_usd", 0) for r in rows) == pytest.approx(0.001 * calls)  # each call once


def test_stop_ends_a_turn_the_window_left_and_tells_its_engine_call(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = daemon.spaces.create({"name": "Studio"})["id"]
    told: list[bool] = []

    def blocked() -> None:
        cancel = current_limits().cancel
        assert cancel is not None, "a chat turn's calls run under its Stop"
        told.append(cancel.wait(5))
        raise EngineError(STOPPED)

    _use(monkeypatch, Paid(then=blocked))
    first = _leave_after_first(client, {"text": "Plan the week", "space_id": space})
    stopped = client.post(f"/turns/{first['turn_id']}/stop")
    assert stopped.status_code == 200 and stopped.json() == {"turn_id": first["turn_id"], "stopped": True}
    _settled(daemon, space)
    assert told == [True]
    # a turn the person stopped is kept with the line that says so (ADR NEXT-p), and its call booked
    kept = daemon.conversation.list(space)[-1]
    assert (kept["role"], kept["text"], kept["stopped"]) == ("athena", "Here", "You stopped it here.")
    [row] = daemon.ledger.page(50, space)["rows"]
    assert row["ok"] is False and daemon.spend.view(space)["held_usd"] == 0
    again = client.post(f"/turns/{first['turn_id']}/stop")
    assert again.json() == {"turn_id": first["turn_id"], "stopped": False}  # it had ended


def test_a_window_that_stays_reads_the_whole_turn_as_before(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = daemon.spaces.create({"name": "Studio"})["id"]
    _use(monkeypatch, Paid())
    reply = client.post("/run", json={"text": "Hi", "space_id": space})
    lines = [json.loads(x) for x in reply.text.splitlines()]
    assert [e["type"] for e in lines] == ["start", "text", "text", "text", "done"]
    assert [e["seq"] for e in lines] == sorted(e["seq"] for e in lines)
    assert not daemon.busy.running(space)

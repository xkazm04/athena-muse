"""A turn whose window left runs to its end and is kept (ADR NEXT-f, needs.md): the window stops reading, the
turn does not. Coming back shows the finished page, its busy hold is released at its end, and each of its
calls is on the ledger once. Stop still stops it: `POST /turns/{id}/stop`."""

from __future__ import annotations

import asyncio
import json
import threading
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.driven import Driven, Turns
from athena.engine import EngineError
from athena.engine.cli import STOPPED, current_limits
from athena.needs import lifecycle
from athena.usage.params import Params
from needs_kit import TRIP, Threaded
from turn_kit import COST, Paid, _leave_after_first, _settled, _use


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
    inside = threading.Event()

    def blocked() -> None:
        cancel = current_limits().cancel
        assert cancel is not None, "a chat turn's calls run under its Stop"
        inside.set()
        told.append(cancel.wait(60))
        raise EngineError(STOPPED)

    _use(monkeypatch, Paid(then=blocked))
    first = _leave_after_first(client, {"text": "Plan the week", "space_id": space})
    assert inside.wait(60)  # a Stop before that ends the turn between two events: the next test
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


def test_stop_between_two_events_ends_the_turn_before_its_call_goes_on(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = daemon.spaces.create({"name": "Studio"})["id"]
    pressed: list[bool] = []

    def press() -> None:
        [turn_id] = daemon.turns._live
        pressed.append(daemon.turns.stop(turn_id))

    _use(monkeypatch, Paid(then=press))
    _leave_after_first(client, {"text": "Plan the week", "space_id": space})
    _settled(daemon, space)
    kept = daemon.conversation.list(space)[-1]
    assert pressed == [True] and kept["stopped"] == "You stopped it here."
    assert "the plan" not in kept["text"] and daemon.spend.view(space)["held_usd"] == 0


def test_a_window_is_let_go_at_once_while_she_still_thinks(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = daemon.spaces.create({"name": "Studio"})["id"]
    go = threading.Event()
    thought: list[bool] = []
    _use(monkeypatch, Paid(then=lambda: thought.append(go.wait(60))))
    with client.stream("POST", "/run", json={"text": "Plan the week", "space_id": space}) as reply:
        lines = reply.iter_lines()
        first, second = json.loads(next(lines)), json.loads(next(lines))
        assert (first["type"], second["type"]) == ("start", "text")
    assert not thought and daemon.turns.running(first["turn_id"]) is not None  # it left, and she goes on
    go.set()
    _settled(daemon, space)
    assert thought == [True] and daemon.conversation.list(space)[-1]["text"] == "Here is the plan."


def test_turns_read_at_once_hold_no_thread_and_lose_no_event() -> None:
    many, each = 120, 30
    turns = [Driven({"type": "start", "turn_id": f"turn_{n}"}) for n in range(many)]

    async def read(turn: Driven) -> list[int]:
        return [e["n"] async for e in turn.heard() if "n" in e]

    async def all_of_them() -> tuple[int, list[list[int]]]:
        readers = [asyncio.create_task(read(t)) for t in turns]
        await asyncio.sleep(0.05)
        waiting = threading.active_count()

        def say(some: list[Driven]) -> None:
            for n in range(each):
                for turn in some:
                    turn.put({"type": "text", "n": n})
            for turn in some:
                Turns()._run(turn, iter(()))  # it ends, as every turn does

        voices = [threading.Thread(target=say, args=(turns[k::4],)) for k in range(4)]
        for voice in voices:
            voice.start()
        got = await asyncio.wait_for(asyncio.gather(*readers), 60)
        for voice in voices:
            voice.join(60)
        return waiting, got

    before = threading.active_count()
    waiting, got = asyncio.run(all_of_them())
    assert waiting == before
    assert got == [list(range(each))] * many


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

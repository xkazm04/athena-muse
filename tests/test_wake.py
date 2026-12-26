"""Checks that admit they were asleep (ADR 0051): a span the computer slept through or the daemon was
stopped for is found from the clocks and the heartbeat, recorded with the runs each routine missed, said
on the routine and on `GET /status`; waking looks again for unconfirmed sends in Sent mail before
anything retries and runs the twins' checks first, and nothing is back-filled."""

from __future__ import annotations

import asyncio
import sqlite3
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock, wake
from athena.app import Daemon
from athena.clock import iso, mint
from athena.contracts import (
    ASLEEP_KEPT,
    ASLEEP_MIN_S,
    ASLEEP_SHOWN_S,
    AppEvent,
    AsleepSpan,
    DaemonStatus,
    Routine,
)
from athena.export import KEPT_OUT, bundle
from athena.routines.context import RunContext
from athena.routines.host import Host
from athena.store import Store
from athena.twins import missions
from athena.wake import Mark, Wake, missed, slept
from connectors_kit import conforms
from missions_kit import MissionEngine, MissionWorld, use
from records_kit import project
from routines_kit import PricedEngine, kind, watch_of
from test_twin_missions import sign
from test_twin_send_checks import held

T0 = datetime(2026, 12, 20, 22, 0, tzinfo=UTC)


class Clocks:
    """A wall clock and a steady clock a test moves by hand."""

    def __init__(self, wall: datetime, steady_s: float = 1000.0) -> None:
        self.wall, self.steady_s = wall, steady_s

    def run(self, seconds: float) -> None:  # both clocks run: awake, or asleep where both run through it
        self.wall += timedelta(seconds=seconds)
        self.steady_s += seconds

    def sleep(self, seconds: float) -> None:  # the steady clock stands while the computer sleeps
        self.wall += timedelta(seconds=seconds)

    def wake_of(self, store: Store) -> Wake:
        return Wake(store, wall=lambda: self.wall, steady_s=lambda: self.steady_s)


# --- the rules, pure -------------------------------------------------------------------------------


def test_sleep_is_the_wall_clock_running_on_past_the_steady_one_or_past_the_wait() -> None:
    before = Mark(T0, 100.0)

    def after(wall_s: float, steady_s: float) -> Mark:
        return Mark(T0 + timedelta(seconds=wall_s), 100.0 + steady_s)

    assert not slept(before, after(30, 30), 30)  # a wait as asked
    assert not slept(before, after(30 + ASLEEP_MIN_S, 30 + ASLEEP_MIN_S), 30)  # late, within the threshold
    assert slept(before, after(7200, 30), 30)  # the steady clock stood (it slept, and it counts)
    assert slept(before, after(7200, 7200), 30)  # both clocks ran through it, the wait took hours
    assert not slept(before, after(-3600, 30), 30)  # the wall clock was set back: never sleep


def test_missed_runs_are_the_cadence_slots_inside_the_span() -> None:
    hour = 3600
    since, until = T0, T0 + timedelta(hours=10)
    assert missed(6 * hour, T0 - timedelta(hours=1), since, until) == 2  # 22:00 and 04:00
    assert missed(6 * hour, T0 + timedelta(hours=2), since, until) == 2  # 00:00 and 06:00
    assert missed(6 * hour, T0 + timedelta(hours=11), since, until) == 0  # not due before it woke
    assert missed(hour, T0, since, until) == 11  # both ends count
    assert missed(hour, T0, until, since) == 0 and missed(0, T0, since, until) == 0


# --- found from the clocks and the heartbeat ------------------------------------------------------


def test_a_stopped_daemon_is_found_by_its_last_heartbeat(daemon: Daemon) -> None:
    clocks = Clocks(T0)
    found = clocks.wake_of(daemon.store)
    assert found.started() is None  # its first start: nothing to look back on
    clocks.run(ASLEEP_MIN_S)  # restarted within the threshold
    assert found.started() is None
    clocks.run(10 * 3600)
    assert found.started() == (T0 + timedelta(seconds=ASLEEP_MIN_S), clocks.wall)
    assert wake.status(daemon.store)["started"] == iso(clocks.wall)


def test_a_slept_computer_is_found_after_a_wait_on_either_kind_of_clock(daemon: Daemon) -> None:
    clocks = Clocks(T0)
    found = clocks.wake_of(daemon.store)
    mark = found.mark()
    clocks.run(30)
    assert found.after(mark, 30) is None
    mark = found.mark()
    clocks.run(30)
    clocks.sleep(3 * 3600)  # the steady clock stood
    assert found.after(mark, 30) == (mark.wall, clocks.wall)
    mark = found.mark()
    clocks.run(3 * 3600)  # both ran through it: the wait took hours
    assert found.after(mark, 30) == (mark.wall, clocks.wall)
    assert wake.status(daemon.store)["alive_at"] == iso(clocks.wall)  # every look beats


# --- recorded, and said on the wire ---------------------------------------------------------------


def _ran_hours_ago(daemon: Daemon, routine_id: str, hours: float) -> None:
    """One completed run of the routine, `hours` before now."""
    then = iso(datetime.now(UTC) - timedelta(hours=hours))
    run = {"id": mint("run_"), "routine_id": routine_id, "started": then, "ended": then, "outcome": "ran"}
    run |= {"found": 0, "kept": 0, "cards": 0}
    daemon.routines.write_run(run)  # type: ignore[arg-type]


def _host(daemon: Daemon, clocks: Clocks) -> Host:
    built = PricedEngine()
    return Host(daemon, lambda: built, wake=clocks.wake_of(daemon.store))


@pytest.fixture
def told(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    published: list[dict[str, Any]] = []
    monkeypatch.setattr(daemon.events, "publish", published.append)
    return published


def test_waking_records_what_each_routine_missed_and_catches_up_once(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch, told: list[dict[str, Any]]
) -> None:
    calls: list[str] = []

    def ran(ctx: RunContext) -> None:
        calls.append(ctx.routine["id"])

    kind(monkeypatch, ran)
    space = project(daemon, ["creator", "track"])
    watch = watch_of(daemon, space)  # every 6 hours
    _ran_hours_ago(daemon, watch, 13)  # due 7 hours ago
    now = datetime.now(UTC)
    clocks = Clocks(now - timedelta(hours=10))
    host = _host(daemon, clocks)
    host.wake.beat()  # the daemon was last alive ten hours ago
    clocks.run(10 * 3600)
    span = host.on_start()
    assert span is not None and span["why"] == "stopped"
    conforms(span, AsleepSpan)
    assert (span["missed"], span["routines"]) == (2, 1)  # 6 h slots at -10 h and -4 h fall inside
    assert "(Athena was not running)" in span["line"] and "2 routine runs missed" in span["line"]

    routine = daemon.routines.get(watch)
    conforms(routine, Routine)
    assert routine["asleep"] == {
        "since": span["since"],
        "until": span["until"],
        "why": "stopped",
        "missed": 2,
    }
    woke = [e for e in told if e["type"] == "woke"]
    assert woke == [{"type": "woke", "asleep": span}]
    conforms(woke[0], AppEvent)
    assert [e["routine"]["id"] for e in told if e["type"] == "routine"] == [watch]

    status = client.get("/status").json()
    conforms(status, DaemonStatus)
    assert status["asleep"] == [span] and status["alive_at"] == iso(clocks.wall)

    host.tick()
    host.tick()
    assert calls == [watch]  # caught up once, nothing back-filled


def test_the_host_looks_back_when_it_starts_and_beats_when_it_stops(daemon: Daemon) -> None:
    clocks = Clocks(datetime.now(UTC) - timedelta(hours=3))
    host = _host(daemon, clocks)
    host.wake.beat()
    clocks.run(3 * 3600)

    async def main() -> None:
        host.start()
        await asyncio.sleep(0.3)
        clocks.run(5)
        await host.stop()

    asyncio.run(main())
    assert [s["why"] for s in wake.spans(daemon.store)] == ["stopped"]
    assert wake.status(daemon.store)["alive_at"] == iso(clocks.wall)  # its last beat, as it stopped


@pytest.mark.parametrize(
    ("works", "sleeps", "told"), [(0, 3 * 3600, 1), (3 * 3600, 0, 0), (1200, 3 * 3600, 1)]
)
def test_a_sleep_in_the_middle_of_a_long_tick_is_seen_and_the_work_itself_is_none(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch, works: int, sleeps: int, told: int
) -> None:
    clocks, awake = Clocks(datetime.now(UTC)), [1000.0]
    monkeypatch.setattr(clock, "awake_s", lambda: awake[0])
    host = _host(daemon, clocks)
    host.wake.beat()
    ticks: list[int] = []

    def tick() -> None:
        ticks.append(1)
        if len(ticks) == 1:
            clocks.run(works + sleeps)  # on Windows the steady clock runs through a sleep
            awake[0] += works

    monkeypatch.setattr(host, "tick", tick)
    monkeypatch.setattr(host, "_tick_s", 0.05)

    async def main() -> None:
        host.start()
        await asyncio.sleep(0.4)
        await host.stop()

    asyncio.run(main())
    assert len(ticks) > 1
    assert [s["why"] for s in wake.spans(daemon.store)] == ["slept"] * told


def test_a_paused_routine_or_a_closed_project_misses_nothing(daemon: Daemon) -> None:
    paused = project(daemon, ["creator", "track"])
    daemon.routines.change(watch_of(daemon, paused), {"state": "paused"})
    closed = project(daemon, ["creator", "track"])
    watch_of(daemon, closed)
    daemon.spaces.set_phase(closed, "delivered")
    daemon.spaces.set_phase(closed, "closed")
    now = datetime.now(UTC)
    span = wake.record(daemon, now - timedelta(days=2), now, "slept")
    assert (span["missed"], span["routines"]) == (0, 0)
    assert span["line"].endswith("No routine missed a run.")


def test_a_routine_says_what_it_missed_for_a_day(daemon: Daemon) -> None:
    space = project(daemon, ["creator", "track"])
    watch = watch_of(daemon, space)
    _ran_hours_ago(daemon, watch, 13)  # due 7 hours ago: its slots at -7 h and -1 h fall inside
    now = datetime.now(UTC)
    span = wake.record(daemon, now - timedelta(hours=8), now, "slept")
    assert wake.routine_asleep(daemon.store, watch, now)["missed"] == 2  # type: ignore[index]
    later = now + timedelta(seconds=ASLEEP_SHOWN_S + 1)
    assert wake.routine_asleep(daemon.store, watch, later) is None
    assert wake.routine_asleep(daemon.store, "rtn_other", now) is None
    assert span["id"].startswith("slp_")


def test_only_the_newest_spans_are_kept(daemon: Daemon) -> None:
    for n in range(ASLEEP_KEPT + 3):
        start = T0 + timedelta(days=n)
        wake.record(daemon, start, start + timedelta(hours=1), "slept")
    kept = daemon.store.query("SELECT until FROM asleep ORDER BY until")
    assert len(kept) == ASLEEP_KEPT and kept[0]["until"] == iso(T0 + timedelta(days=3, hours=1))
    assert len(wake.status(daemon.store)["asleep"]) == 10


def test_status_says_nothing_it_does_not_know(client: TestClient) -> None:
    assert client.get("/status").json() == {"asleep": []}  # the checks never ran here


def test_the_spans_stay_on_this_computer(daemon: Daemon) -> None:
    now = datetime.now(UTC)
    wake.record(daemon, now - timedelta(hours=2), now, "slept")
    made = bundle(daemon.store.db)
    assert "asleep" not in made["data"] and "asleep" in KEPT_OUT
    assert {"what": "the table asleep", "why": KEPT_OUT["asleep"]} in made["manifest"]["left_out"]


def test_an_older_database_gains_the_table(tmp_path: Path) -> None:
    path = tmp_path / "old.db"
    sqlite3.connect(path).close()
    store = Store(path)
    assert wake.status(store) == {"asleep": []}
    store.close()


# --- what waking does ------------------------------------------------------------------------------


def _live_twin_routine(daemon: Daemon) -> str:
    space = daemon.spaces.create({"name": "Outreach"})["id"]
    twin_id = mint("twn_")
    now = iso(datetime.now(UTC))
    daemon.store.run(
        "INSERT INTO twins(id, space_id, state, need, sketch, asked, created, updated) "
        "VALUES (?,?,?,?,?,?,?,?)",
        (twin_id, space, "live", "reply to creators", "{}", "{}", now, now),
    )
    (routine,) = [r for r in daemon.routines.ensure_defaults(space) if r["kind"] == "twin"]
    return routine["id"]


def test_waking_runs_the_twins_checks_first_whether_due_or_not(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    worked: list[str] = []

    def twin_run(ctx: RunContext) -> None:
        worked.append(ctx.routine["id"])

    monkeypatch.setattr("athena.routines.twin.run", twin_run)
    routine = _live_twin_routine(daemon)
    _ran_hours_ago(daemon, routine, 0)  # it just ran: not due for five minutes
    clocks = Clocks(datetime.now(UTC))
    host = _host(daemon, clocks)
    host.tick()
    assert worked == []
    mark = host.wake.mark()
    clocks.run(30)
    clocks.sleep(ASLEEP_MIN_S + 60)
    span = host.after_wait(mark)
    assert span is not None and span["why"] == "slept"
    host.tick()
    host.tick()
    assert worked == [routine]  # once, first, then back on its cadence


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def _unconfirmed(world: MissionWorld, engine: MissionEngine) -> dict[str, Any]:
    """A signed send that went, and whose answer never came: its card waits with the key pending."""
    _, _, card = held(world, engine)
    world.lost = True
    sign(world, card["id"], status=400)
    world.lost = False
    back = world.daemon.gate.get(card["id"])
    assert back["state"] == "waiting" and "pending" in back["args"] and len(world.sent) == 1
    return dict(back)


def test_waking_finds_an_unconfirmed_send_in_sent_mail_and_never_sends_it_again(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    card = _unconfirmed(world, engine)
    host = _host(daemon, Clocks(datetime.now(UTC)))
    now = datetime.now(UTC)
    host.woke(now - timedelta(hours=1), now, "slept")
    settled = daemon.gate.get(card["id"])
    assert settled["state"] == "approved" and settled["outcome"] == missions.FOUND_SIGN
    assert len(world.sent) == 1
    again = sign(world, card["id"])  # a late signature answers the recorded card
    assert again["outcome"] == missions.FOUND_SIGN and len(world.sent) == 1


def test_an_unconfirmed_send_waits_as_it_was_when_sent_mail_cannot_be_asked(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    card = _unconfirmed(world, engine)
    world.threads[card["args"]["thread"]].pop()  # the conversation does not show it yet
    world.search_status = 500
    assert missions.recheck_all(daemon) == 0
    assert daemon.gate.get(card["id"])["state"] == "waiting" and len(world.sent) == 1


def test_an_unconfirmed_send_that_did_not_go_waits_for_its_signature(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    _, _, card = held(world, engine)
    world.send_status = 503  # no answer, and it did not go
    sign(world, card["id"], status=400)
    assert "pending" in daemon.gate.get(card["id"])["args"] and world.sent == []
    assert missions.recheck_all(daemon) == 0  # not in the conversation, not in Sent mail
    assert daemon.gate.get(card["id"])["state"] == "waiting" and world.sent == []  # nothing retried


def test_a_card_being_signed_is_not_settled_under_it(daemon: Daemon) -> None:
    card = daemon.gate.file("", "twin_send", {"text": "hi"}, "Send hi")
    assert daemon.gate.settle(card["id"], "It had gone.") is True
    assert daemon.gate.settle(card["id"], "Again.") is False  # decided already
    assert daemon.gate.get(card["id"])["outcome"] == "It had gone."

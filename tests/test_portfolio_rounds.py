"""What she reads by herself (`portfolio/rounds.py`, ADR 0197): which project, when, and how many a day."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest

from athena.app import Daemon
from athena.clock import iso
from athena.engine import EngineError
from athena.portfolio import rounds, store
from athena.usage.params import Params
from partner_kit import T0, Hands, heard
from portfolio_kit import READ, Model, clocks, flat, runs_on


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> Model:
    engine = Model()
    runs_on(monkeypatch, engine)
    return engine


@pytest.fixture
def hands(monkeypatch: pytest.MonkeyPatch, daemon: Daemon) -> Hands:
    """The clock, and no page of the day written beside what is read."""
    Params(daemon.settings).set("journal_on", False)
    return clocks(monkeypatch)


def _used(daemon: Daemon, name: str, minutes_ago: float) -> str:
    """A project last used that long before T0."""
    space_id = flat(daemon, name)
    _use(daemon, space_id, minutes_ago)
    return space_id


def _use(daemon: Daemon, space_id: str, minutes_ago: float) -> None:
    at = iso(T0 - timedelta(minutes=minutes_ago))
    daemon.store.run("UPDATE spaces SET updated = ? WHERE id = ?", (at, space_id))
    daemon.store.run("UPDATE turns SET created = ? WHERE space_id = ?", (at, space_id))


def _read(daemon: Daemon) -> list[str]:
    """The projects she has read, by name."""
    names = {s["id"]: s["name"] for s in daemon.spaces.list()}
    return sorted(names[i] for i in store.read_at(daemon.store))


def _all(daemon: Daemon, most: int = 9) -> int:
    """Looks until one reads nothing; how many did."""
    return next(n for n in range(most) if not rounds.tick(daemon))


def test_one_look_reads_one_project_the_last_used_first(
    monkeypatch: pytest.MonkeyPatch, hands: Hands, daemon: Daemon, engine: Model
) -> None:
    _used(daemon, "Old", 500)
    new = _used(daemon, "New", 40)
    events = heard(monkeypatch, daemon)
    assert rounds.tick(daemon) and _read(daemon) == ["New"]
    assert events == [{"type": "space_changed", "space_id": new}]
    assert rounds.tick(daemon) and _read(daemon) == ["New", "Old"]
    assert not rounds.tick(daemon) and len(engine.sent) == 2


def test_an_athena_being_made_is_not_read(hands: Hands, daemon: Daemon, engine: Model) -> None:
    being_made = _used(daemon, "Mira", 40)
    daemon.store.run("UPDATE spaces SET making = 1 WHERE id = ?", (being_made,))
    _used(daemon, "Flat", 500)
    assert _all(daemon) == 1 and _read(daemon) == ["Flat"] and len(engine.sent) == 1


def test_a_project_is_left_alone_until_it_is_quiet(hands: Hands, daemon: Daemon, engine: Model) -> None:
    space_id = _used(daemon, "Flat", 29)
    assert not rounds.tick(daemon)
    hands.later(minutes=1)
    with daemon.busy.turn(space_id):
        assert not rounds.tick(daemon)
    Params(daemon.settings).set("portfolio_quiet_min", 60)
    assert not rounds.tick(daemon)
    Params(daemon.settings).set("portfolio_quiet_min", None)
    assert rounds.tick(daemon)


def test_it_is_read_again_only_once_it_was_used_again(hands: Hands, daemon: Daemon, engine: Model) -> None:
    space_id = _used(daemon, "Flat", 40)
    assert rounds.tick(daemon)
    hands.later(days=3)
    assert not rounds.tick(daemon)
    daemon.conversation.append(space_id, "person", "We took it.")
    hands.later(minutes=31)
    assert rounds.tick(daemon) and not rounds.tick(daemon)


def test_no_more_are_read_in_a_day_than_the_person_allows(
    hands: Hands, daemon: Daemon, engine: Model
) -> None:
    Params(daemon.settings).set("portfolio_per_day", 2)
    for n in range(4):
        _used(daemon, str(n), 40 + n)
    assert _all(daemon) == 2
    hands.later(hours=13)  # one at night: it is still the same day, which begins in the morning
    assert not rounds.tick(daemon)
    hands.later(hours=8)
    assert _all(daemon) == 2


def test_a_closed_project_is_read_once(hands: Hands, daemon: Daemon, engine: Model) -> None:
    space_id = _used(daemon, "Flat", 40)
    daemon.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (space_id,))
    assert rounds.tick(daemon)
    hands.later(days=1)
    daemon.store.run("UPDATE spaces SET updated = ?", (hands.iso(),))
    hands.later(days=1)
    assert not rounds.tick(daemon)


def test_the_persons_own_word_on_a_project_is_no_reading_of_hers(
    hands: Hands, daemon: Daemon, engine: Model
) -> None:
    store.set_own(daemon.store, _used(daemon, "Flat", 40), {"category": "Money"})
    assert rounds.tick(daemon)


def test_a_made_up_reading_makes_room_for_a_real_one(hands: Hands, daemon: Daemon, engine: Model) -> None:
    space_id = _used(daemon, "Flat", 40)
    store.put_reading(daemon.store, space_id, "(Simulated)", "(Simulated) Nobody read it.", [])
    assert rounds.tick(daemon)


def test_what_came_to_nothing_is_not_tried_again_at_once(
    monkeypatch: pytest.MonkeyPatch, hands: Hands, daemon: Daemon
) -> None:
    engine = Model("no JSON")
    runs_on(monkeypatch, engine)
    space_id = _used(daemon, "Flat", 40)
    assert not rounds.tick(daemon) and not rounds.tick(daemon) and len(engine.sent) == 1
    hands.later(hours=6)
    assert not rounds.tick(daemon) and len(engine.sent) == 2
    daemon.conversation.append(space_id, "person", "We took it.")
    hands.later(minutes=31)
    engine.answers = [READ]
    assert rounds.tick(daemon)


def test_a_call_that_breaks_is_counted_all_the_same(
    monkeypatch: pytest.MonkeyPatch, hands: Hands, daemon: Daemon, engine: Model
) -> None:
    _used(daemon, "Flat", 40)

    def breaks(*_: object) -> None:
        raise RuntimeError("a fault of ours")

    monkeypatch.setattr("athena.portfolio.reader.read_one", breaks)
    with pytest.raises(RuntimeError):
        rounds.tick(daemon)
    assert not rounds.tick(daemon)


def test_an_empty_project_costs_nothing_and_stops_nobody(hands: Hands, daemon: Daemon, engine: Model) -> None:
    Params(daemon.settings).set("portfolio_per_day", 1)
    empty = daemon.spaces.create({"name": "Empty"})["id"]
    _use(daemon, empty, 35)
    assert not rounds.tick(daemon) and engine.sent == []
    _used(daemon, "Flat", 40)
    assert rounds.tick(daemon) and _read(daemon) == ["Flat"]


def test_she_reads_nothing_when_the_person_switched_it_off(
    hands: Hands, daemon: Daemon, engine: Model
) -> None:
    _used(daemon, "Flat", 40)
    Params(daemon.settings).set("portfolio_on", False)
    assert not rounds.tick(daemon)


def test_nothing_happens_by_itself_with_the_stand_in(hands: Hands, daemon: Daemon) -> None:
    _used(daemon, "Flat", 40)
    assert not rounds.tick(daemon) and _read(daemon) == []


def test_under_local_only_a_project_on_an_engine_elsewhere_waits(
    monkeypatch: pytest.MonkeyPatch, hands: Hands, daemon: Daemon
) -> None:
    _used(daemon, "Home", 45)
    away = _used(daemon, "Away", 40)
    daemon.store.run("UPDATE spaces SET engine = 'claude_api', model = 'm' WHERE id = ?", (away,))
    daemon.settings.set("local_only", "1")
    assert daemon.settings.local_only()
    engine, real = Model(), rounds.ask.engine_for

    def engine_for(d: Daemon, space_id: str) -> Any:
        return real(d, space_id) if space_id == away else engine

    monkeypatch.setattr("athena.keys.KeyStore.get", lambda *_: "k")
    with pytest.raises(EngineError):
        real(daemon, away)
    monkeypatch.setattr("athena.portfolio.ask.engine_for", engine_for)
    assert _all(daemon) == 1 and _read(daemon) == ["Home"]


def test_she_waits_while_a_plan_is_as_good_as_used_up(
    monkeypatch: pytest.MonkeyPatch, hands: Hands, daemon: Daemon, engine: Model
) -> None:
    _used(daemon, "Flat", 40)
    monkeypatch.setattr(daemon.usage.acting, "hold", lambda *_: {"reason": "plan_low"})
    assert not rounds.tick(daemon)


def test_two_looks_at_once_read_it_once(hands: Hands, daemon: Daemon, engine: Model) -> None:
    _used(daemon, "Flat", 40)
    _used(daemon, "Japan", 50)
    second: list[bool] = []
    engine.meanwhile = lambda: second.append(rounds.tick(daemon))
    assert rounds.tick(daemon) and second == [False]

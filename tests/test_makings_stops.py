"""What ends in the middle (ADR 0192): a call refused, a call too slow, Stop during every kind of work, the
app closed on it, the project closed or erased."""

from __future__ import annotations

import sqlite3
import time
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path
from typing import Any

import pytest

from athena import pictures
from athena.app import Daemon
from athena.contracts import ROUTES
from athena.engine import CannotRun, EngineError, TextDelta
from athena.engine.cli import check_stopped, current_limits, under
from athena.makings import desk, session
from athenas_kit import client_of
from makings_kit import OWL, Drawer, Hand, Held, Model, Refused, drawer, hand, held, model, own

__all__ = ["drawer", "hand", "held", "model"]


def reason(hand: Hand) -> tuple[str, str]:
    now = hand.see()["trouble"]
    return now["what"], now.get("reason_code", {}).get("code", now["reason"])  # type: ignore[union-attr]


# --- refused, or slow ------------------------------------------------------------------------------------


@pytest.mark.parametrize("why", [CannotRun("Claude Code is not signed in"), EngineError("It broke.")])
def test_a_refused_call_says_so_and_changes_nothing(hand: Hand, model: Model, why: Exception) -> None:
    model.next["talk"] = [why]
    hand.say("an old owl")
    assert reason(hand) == ("talk", str(why))
    assert (
        hand.now["chosen"] == {"matter": "embers"}
        and hand.lines == ["an old owl"]
        and "reading" not in hand.now
    )
    model.next["talk"] = [OWL]
    hand.say("an old owl")
    assert "trouble" not in hand.now and hand.now["who"] == "an old owl"
    model.next["look"] = [why]
    hand.drawn()
    assert reason(hand) == ("pictures", str(why)) and hand.now["rounds"] == []


def test_a_call_that_takes_too_long_ends_at_the_persons_limit(
    hand: Hand, model: Model, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The limit is `answer_max_s`; a real one is at least a minute, so its clock is turned here."""
    from athena.makings import calls

    real, given = calls.limits, []

    def soon(daemon: Daemon, work: Any) -> Any:
        given.append(real(daemon, work))
        return type(given[0])(0.05, given[0].cancel, named=True)

    monkeypatch.setattr(calls, "limits", soon)

    def words() -> Iterator[TextDelta]:
        for _ in range(500):  # one now and then, for five seconds
            time.sleep(0.01)
            current_limits().check()  # as every engine looks at its clock
            yield TextDelta(" ")

    def slow(_messages: list[dict[str, Any]], _tools: Any) -> Iterator[TextDelta]:
        return under(words())

    monkeypatch.setattr(model, "complete", slow)
    hand.say("an old owl")
    assert (given[0].timeout_s, given[0].named) == (600, True)
    assert reason(hand) == ("talk", "engines.time_limit") and "reading" not in hand.now


# --- stopped ---------------------------------------------------------------------------------------------


def stopped_during(hand: Hand) -> None:
    """Stop, pressed from another thread than the one that works."""
    hand.do("stop")
    assert "doing" not in hand.now and "reading" not in hand.now


def test_stop_while_she_reads(hand: Hand, model: Model) -> None:
    model.next["talk"] = [OWL]
    model.during = lambda: stopped_during(hand)
    hand.say("an old owl")
    assert hand.lines == ["an old owl"] and "who" not in hand.now and "trouble" not in hand.now
    hand.do("undo")
    assert hand.now["said"] == []


def test_stop_in_the_middle_of_a_round_keeps_what_is_there(hand: Hand, drawer: Drawer) -> None:
    hand.daemon.usage.params.set("pictures_at_once", 1)

    def during(n: int) -> None:
        if n == 2:
            stopped_during(hand)
        if n >= 2:
            check_stopped()  # as a real drawer does

    drawer.during = during
    hand.drawn()
    (round_,) = hand.now["rounds"]
    assert len(round_["pictures"]) == 2 and "missing" not in round_ and "trouble" not in hand.now
    assert hand.now["step"] == "rounds" and hand.asks == "round" and hand.now["draws"]["left"] == 22
    drawer.during = lambda _n: None
    hand.drawn()
    assert len(hand.pictures()) == 6


def test_what_was_ready_at_the_very_moment_of_stop_is_not_taken(
    hand: Hand, drawer: Drawer, model: Model, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The model or the drawer was quicker than the Stop: what they bring is nobody's any more."""
    from athena.makings import reading

    read = reading.talk

    def late(*given: Any) -> Any:
        hand.do("stop")
        return read(*given)

    model.next["talk"] = [OWL]
    with monkeypatch.context() as slower:
        slower.setattr(reading, "talk", late)
        hand.say("an old owl")
    assert "who" not in hand.now and hand.lines == ["an old owl"]

    hand.daemon.usage.params.set("pictures_at_once", 1)
    waiting = Held()

    def during(n: int) -> None:
        if n == 2:
            hand.do("stop")
            monkeypatch.setattr(desk, "RUNNER", waiting)
            hand.do("draw")  # the next round is begun before this picture comes

    drawer.during = during
    hand.drawn()
    first, second = hand.now["rounds"]
    assert len(first["pictures"]) == 2 and second["pictures"] == []
    assert len(hand.now["doing"]["trying"]) == 4 and hand.now["draws"]["left"] == 22


def test_stop_before_the_first_picture_leaves_no_round(hand: Hand, drawer: Drawer, model: Model) -> None:
    model.next["talk"] = [OWL]
    hand.say("an old owl")
    for during in (lambda: setattr(model, "during", lambda: stopped_during(hand)), lambda: None):
        during()  # once while the words are looked at, once while the first is drawn
        drawer.during = lambda _n: (stopped_during(hand), check_stopped())
        hand.drawn()
        assert hand.now["rounds"] == [] and hand.now["step"] == "talk" and hand.asks == "draw"
        assert "trouble" not in hand.now
    hand.do("undo")
    assert "who" not in hand.now  # a press of which nothing came is not in the way


def test_stop_while_the_second_picture_is_drawn(hand: Hand, drawer: Drawer) -> None:
    hand.drawn()
    drawer.during = lambda _n: (stopped_during(hand), check_stopped())
    hand.kept()
    assert "lids" not in hand.now["kept"] and hand.now["step"] == "alive" and "trouble" not in hand.now
    drawer.during = lambda _n: None
    hand.kept()
    assert "lids" in hand.now["kept"]


def test_stop_ends_both_and_is_never_refused(hand: Hand, held: Held, disk: Daemon) -> None:
    hand.do("draw")
    hand.do("say", words="and quickly")
    assert hand.now["reading"] and hand.now["doing"]["what"] == "pictures"
    works = desk.of(disk).all(hand.id)
    disk.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (hand.id,))
    hand.do("stop")
    assert "doing" not in hand.now and all(w.cancel.is_set() for w in works)
    rev = hand.now["rev"]
    assert hand.do("stop")["rev"] == rev  # nothing to end: nothing changes
    held.go()
    assert hand.see()["rev"] == rev


# --- the app closed on it --------------------------------------------------------------------------------


def reopened(hand: Hand, folder: Path) -> Hand:
    """A new daemon on the same folder. The old one's threads are gone with it."""
    hand.daemon.store.close()
    now, fresh = hand.now, Daemon.open(folder)
    out = object.__new__(Hand)
    out.daemon, out.client, out.now = fresh, client_of(fresh), now
    return out


def test_the_app_closed_in_the_middle_says_what_did_not_finish(
    hand: Hand, held: Held, tmp_path: Path, model: Model
) -> None:
    hand.do("say", words="an old owl")
    hand = reopened(hand, tmp_path / "data")
    assert reason(hand) == ("talk", "makings.trouble.closed.talk") and "reading" not in hand.now
    assert hand.now["said"][0]["text"] == "an old owl"

    hand.do("draw")
    hand = reopened(hand, tmp_path / "data")
    assert reason(hand) == ("pictures", "makings.trouble.closed.pictures")
    assert hand.now["rounds"] == [] and hand.asks == "draw"

    held.works.clear()
    hand.do("draw")
    held.go()
    hand.see()
    hand.do("keep", picture_id=hand.pictures()[0])
    hand = reopened(hand, tmp_path / "data")
    assert reason(hand) == ("lids", "makings.trouble.closed.lids")
    held.works.clear()
    hand.do("keep", picture_id=hand.pictures()[0])
    held.go()
    hand.see()
    hand.alive()
    assert "trouble" not in hand.now
    hand = reopened(hand, tmp_path / "data")
    rev = hand.now["rev"]
    assert hand.see()["rev"] == rev and hand.now["card"]["name"] == "Your Athena"
    hand.daemon.store.close()


def test_what_was_drawn_before_the_app_closed_is_still_there(
    hand: Hand, drawer: Drawer, tmp_path: Path
) -> None:
    hand.daemon.usage.params.set("pictures_at_once", 1)
    folder, copy = tmp_path / "data", tmp_path / "killed.db"

    def during(n: int) -> None:
        if n != 2:
            return
        while len(hand.see()["rounds"][0]["pictures"]) < 2:  # the second is written while the third is drawn
            time.sleep(0.01)
        with closing(sqlite3.connect(folder / "athena.db")) as now, closing(sqlite3.connect(copy)) as out:
            now.backup(out)  # what a process killed at this moment leaves

    drawer.during = during
    hand.drawn()
    hand.daemon.store.close()
    for old in folder.glob("athena.db*"):
        old.unlink()
    copy.rename(folder / "athena.db")
    hand.daemon = fresh = Daemon.open(folder)
    hand.client = client_of(fresh)
    hand.now["rev"] = 0  # the folder went back in time here, which only a test can do
    assert reason(hand) == ("pictures", "makings.trouble.closed.pictures")
    assert len(hand.pictures()) == 2 and hand.asks == "round" and "doing" not in hand.now
    where = ROUTES["space_picture"].format(id=hand.id, picture_id=hand.pictures()[1])
    assert hand.client.get(where).status_code == 200
    fresh.store.close()


# --- the project closed, or erased -----------------------------------------------------------------------


def test_a_closed_project_is_read_and_no_longer_changed(hand: Hand, disk: Daemon) -> None:
    hand.named()
    disk.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (hand.id,))
    was = hand.see()
    id = hand.pictures()[0]
    for name, body in (
        ("say", {"words": "blue"}),
        ("choose", {"field": "colour", "value": "blue"}),
        ("draw", {}),
        ("looked", {"picture_id": id, "fits": True}),
        ("keep", {"picture_id": id}),
        ("day", {"want": True}),
        ("finish", {"name": "Mara"}),
        ("undo", {}),
    ):
        with pytest.raises(Refused) as no:
            hand.do(name, **body)
        assert (no.value.status, no.value.code) == (409, "refusals.closed"), name
    for send in (lambda: hand.bring(own()), hand.alive):
        with pytest.raises(Refused) as no:
            send()
        assert no.value.status == 409
    assert hand.see() == was
    assert disk.athenas.card(was["card"]["id"])["digest"] == was["card"]["digest"]


def test_an_erased_one_takes_nothing_and_leaves_nothing(
    hand: Hand, held: Held, disk: Daemon, model: Model
) -> None:
    hand.do("draw")
    held.go()
    hand.see()
    hand.do("keep", picture_id=hand.pictures()[0])
    held.go()
    hand.see()
    hand.alive()
    id = hand.now["card"]["id"]
    hand.do("say", words="an old owl")
    hand.do("draw")
    assert hand.client.delete(ROUTES["space"].format(id=hand.id)).status_code == 200
    held.go()
    for table in ("makings", "making_steps", "spaces"):
        assert disk.store.query(f"SELECT 1 FROM {table}") == []
    assert not (disk.data_dir / "spaces" / hand.id).exists()  # type: ignore[operator]
    with pytest.raises(Refused) as no:
        hand.see()
    assert no.value.status == 404
    card = disk.athenas.card(id)  # she stays with the person
    assert card["name"] == "Your Athena" and "space_id" not in card


def test_whatever_goes_wrong_nothing_stays_under_way(
    hand: Hand, monkeypatch: pytest.MonkeyPatch, model: Model
) -> None:
    def broken(*_: Any, **__: Any) -> Any:
        raise RuntimeError("a fault of ours")

    monkeypatch.setattr(pictures, "draw_many", broken)
    hand.drawn()
    assert hand.now["rounds"] == [] and "doing" not in hand.now and "trouble" in hand.now
    monkeypatch.setattr(session, "note", broken)
    model.next["talk"] = [OWL]
    hand.do("say", words="an old owl")
    assert "reading" not in hand.see()

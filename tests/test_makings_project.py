"""An Athena being made is a project like any other (ADR 0192): in the list with a mark, last used when the
person last did something in it, and in what is exported, held and erased."""

from __future__ import annotations

import json
import time

import pytest

from athena.app import Daemon
from athena.contracts import ROUTES
from athena.export import bundle
from athena.makings import desk
from athena.makings.store import Makings
from makings_kit import OWL, Hand, Held, Model, Refused, drawer, hand, held, model

__all__ = ["drawer", "hand", "held", "model"]


def test_it_stands_in_the_list_with_a_mark(hand: Hand, disk: Daemon) -> None:
    other = disk.spaces.create({"name": "A bakery"})["id"]
    seen: list[str] = []
    disk.store.db.set_trace_callback(seen.append)
    listed = {s["id"]: s for s in hand.client.get("/spaces").json()["spaces"]}
    disk.store.db.set_trace_callback(None)
    assert (
        len([q for q in seen if q.lstrip().upper().startswith(("SELECT", "WITH"))]) <= 14
    )  # ADR 0061, one for the pages (0188) and one for her readings (0197)
    mine = listed[hand.id]
    assert mine["making"] is True and mine["name"] == "Your Athena"
    assert "empty" not in mine  # it has no needs to ask about, and is not one nobody began
    assert "making" not in listed[other]


def test_it_was_last_used_when_the_person_did_something(hand: Hand, disk: Daemon) -> None:
    def used() -> str:
        listed = hand.client.get("/spaces").json()["spaces"]
        return str(next(s for s in listed if s["id"] == hand.id)["used"])

    before = used()
    time.sleep(1.1)  # the clock of the rows counts seconds
    hand.do("choose", field="colour", value="blue")
    assert used() > before


def test_the_whole_making_is_in_the_export(hand: Hand, disk: Daemon, model: Model) -> None:
    model.next["talk"] = [OWL]
    hand.say("an old owl with my secret wish")
    hand.drawn()
    out = json.loads(json.dumps(bundle(disk.store._db)))
    assert "making" not in json.dumps(out["manifest"]["left_out"])
    tables = out["data"]
    (row,) = tables["makings"]
    assert row["space_id"] == hand.id and "an old owl" in json.dumps(row)
    assert {r["what"] for r in tables["making_steps"]} >= {"begun", "say", "read", "draw", "drawing", "drawn"}
    assert "my secret wish" in json.dumps(tables["making_steps"])


def test_closing_it_says_what_it_holds(hand: Hand) -> None:
    hand.do("choose", field="colour", value="blue")
    said = hand.client.get(ROUTES["space_retention"].format(id=hand.id)).json()
    kept = {k["what"]: k["count"] for k in said["kept"]}
    assert kept["Athena being made, with what was decided"] == 1 and kept["steps of that making"] == 2


def test_a_write_that_fails_leaves_nothing_under_way(
    hand: Hand, held: Held, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Else she would be busy with something nobody does, until the app is started again."""
    with monkeypatch.context() as broken:

        def full(*_: object) -> None:
            raise OSError("the disk is full")

        broken.setattr(Makings, "add", full)
        with pytest.raises(OSError):
            hand.do("draw")
    assert held.works == [] and "doing" not in hand.see()
    assert desk.of(hand.daemon).all(hand.id) == []
    hand.do("draw")
    held.go()
    assert len(hand.see()["rounds"][0]["pictures"]) == 4


def test_erased_by_somebody_else_it_is_simply_not_there(hand: Hand, disk: Daemon) -> None:
    disk.store.run("DELETE FROM makings WHERE space_id = ?", (hand.id,))
    for ask in (hand.see, lambda: hand.do("undo"), lambda: hand.do("stop")):
        with pytest.raises(Refused) as no:
            ask()
        assert (no.value.status, no.value.code) == (404, "makings.none")

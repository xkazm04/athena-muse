"""One filling from the signature to its Undo: what stands, what is asked, a stop and a restart in the middle,
a window that is closed, and what the person does meanwhile."""

from __future__ import annotations

import threading
import time
from typing import Any

import pytest
from starlette.testclient import TestClient

import fill_kit as kit
from athena.app import Daemon
from athena.engine import EngineError
from athena.fill import putting, state
from athena.fill import run as fill
from athena.fill import talk as talks
from athena.own import kinds
from athena.server import create_app
from conftest import TOKEN
from own_kit import held, put


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> kit.Script:
    return kit.ready(monkeypatch, kit.Script())


def part(view: Any, kind: str) -> dict[str, Any]:
    return next(p for p in view["parts"] if p["kind"] == kind)


def test_signed_it_is_full_and_every_line_says_what_it_is(daemon: Daemon, engine: kit.Script) -> None:
    space = kit.made(daemon)
    kit.filled(daemon, space, engine)
    there = kit.all_of(daemon, space)
    assert there["person:anna"]["fields"] == {"name": "Anna", "paid": True}
    assert there["person:ben"]["fields"]["nuts"] == "nuts"
    assert there["step:chairs"]["guessed"] == ["what", "on", "cost"]
    assert there["step:show"].get("guessed", []) == []
    view = fill.view(daemon, space)
    assert view["state"] == "done" and view.get("ended") and "reason_code" not in view
    assert part(view, "step") == {"kind": "step", "lines": 2, "assumed": 1, "state": "filled"}
    assert "sure" not in view
    said = {s["at"]: s["words"] for s in view["said"]}
    where = there["person:anna"]["sources"]["paid"]["at"]
    assert said[where] == "Anna has paid."
    assert view["cost_usd"] > 0
    assert engine.parts() == ["rows", "reads"]


def test_what_nobody_vouched_for_is_asked_and_does_not_stand(daemon: Daemon, engine: kit.Script) -> None:
    engine.says["reads"] = {"claims": [], "relied": []}
    space = kit.made(daemon)
    kit.filled(daemon, space, engine)
    assert "paid" not in held(daemon, space)["person:anna"]
    sure = fill.view(daemon, space).get("sure", [])
    assert [(s["record"], s["field"], s["says"], s["why"]) for s in sure] == [
        ("person:anna", "paid", True, "relied"),
        ("person:ben", "nuts", "nuts", "relied"),
    ]
    put(daemon, space, "person:anna", {"paid": False})  # they answered, whatever they said
    assert [s["record"] for s in fill.view(daemon, space).get("sure", [])] == ["person:ben"]


def test_their_answer_makes_it_stand_or_lets_it_go(daemon: Daemon, engine: kit.Script) -> None:
    engine.says["reads"] = {"claims": [], "relied": []}
    space = kit.made(daemon)
    kit.filled(daemon, space, engine)
    window = TestClient(create_app(daemon, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})
    url = f"/spaces/{space}/fill/sure"
    yes = {"record": "person:anna", "field": "paid", "origin": "person", "take": True}
    no = {"record": "person:ben", "field": "nuts", "origin": "person", "take": False}
    [first, _] = window.get(f"/spaces/{space}/fill").json()["sure"]
    assert (first["name"], first["label"]) == ("Anna", "paid") and "now" not in first
    assert len(window.post(url, json=yes).json()["sure"]) == 1
    assert "sure" not in window.post(url, json=no).json()
    now = kit.all_of(daemon, space)
    assert now["person:anna"]["fields"]["paid"] is True and "guessed" not in now["person:anna"]
    assert "nuts" not in now["person:ben"]["fields"]
    assert window.post(url, json=yes).status_code == 404  # nothing is asked twice
    assert window.post(url, json={**yes, "take": "yes"}).status_code == 400
    kinds.back(daemon, space, 3)  # a line of their own, taken back by itself
    assert set(held(daemon, space)) >= {"person:anna", "step:show"}


@pytest.mark.parametrize("broken", ["off", "fails"])
def test_with_no_second_reader_nothing_others_rely_on_stands(
    daemon: Daemon, engine: kit.Script, broken: str
) -> None:
    if broken == "off":
        daemon.usage.params.set("fill_read", False)
    else:
        engine.says["reads"] = EngineError("The engine is away")
    space = kit.made(daemon)
    kit.filled(daemon, space, engine)
    assert "paid" not in held(daemon, space)["person:anna"]
    if broken == "fails":
        view = fill.view(daemon, space)
        assert view["state"] == "stopped" and view["reason_code"]["code"] == "fill.stopped.engine"
        engine.says["reads"] = kit.VOUCHED
        fill.start(daemon, space)  # "go on" asks the reader again, and not the writer
        assert held(daemon, space)["person:anna"]["paid"] is True
        assert engine.parts() == ["rows", "reads", "reads"]


def test_a_loose_field_becomes_a_draft_and_a_wrong_one_goes(daemon: Daemon, engine: kit.Script) -> None:
    engine.says["reads"] = {
        **kit.VOUCHED,
        "claims": [
            {"record": "step:show", "field": "what", "why": "their word was other", "weight": "loose"},
            {"record": "step:show", "field": "on", "why": "no such day", "weight": "wrong"},
            {"record": "person:ben", "field": "name", "why": "nobody said Ben", "weight": "harm"},
        ],
    }
    space = kit.made(daemon)
    kit.filled(daemon, space, engine)
    there = kit.all_of(daemon, space)
    assert there["step:show"]["fields"] == {"what": "The show", "state": "to do"}
    assert there["step:show"]["guessed"] == ["what"]
    assert "person:ben" not in there


def test_a_press_on_one_field_leaves_the_others_drafts(daemon: Daemon, engine: kit.Script) -> None:
    space = kit.made(daemon)
    kit.filled(daemon, space, engine)
    put(daemon, space, "step:chairs", {"cost": 25})
    assert kit.all_of(daemon, space)["step:chairs"]["guessed"] == ["what", "on"]


def test_one_undo_takes_all_of_it_back_and_leaves_what_they_touched(
    daemon: Daemon, engine: kit.Script
) -> None:
    space = kit.made(daemon)
    kit.filled(daemon, space, engine)
    put(daemon, space, "step:show", {"on": "2027-02-21"})
    put(daemon, space, "person:cy", {"name": "Cy"})
    view = fill.view(daemon, space)
    line = view["change"]
    assert daemon.store.query("SELECT COUNT(*) FROM page_changes WHERE by = 'athena'")[0][0] == 1
    kinds.back(daemon, space, line)
    state.take_back(daemon.store, space, line)
    now = held(daemon, space)
    assert set(now) == {"step:show", "person:cy"} and now["step:show"]["on"] == "2027-02-21"
    after = fill.view(daemon, space)
    assert after["state"] == "undone" and after["asks"] == [] and "said" not in after


def test_talked_on_before_the_signature_there_is_one_filling_and_not_two(
    daemon: Daemon, engine: kit.Script
) -> None:
    space = kit.made(daemon)
    first = kit.rows(daemon, space, engine)
    one = fill.put(daemon, space, first, kit.TALK)
    put(daemon, space, "step:chairs", {"cost": 30})
    engine.says["rows"] = {"values": {}, "records": [kit.ROWS["records"][2]]}
    two = fill.put(daemon, space, kit.rows(daemon, space, engine), kit.TALK)
    assert two != one
    assert set(held(daemon, space)) == {"step:show", "step:chairs"}  # their own press stays
    assert fill.view(daemon, space)["change"] == two


def _gone(daemon: Daemon, space: str, ref: str) -> None:
    line = kit.line_of(daemon, space, by="person", words="")
    kinds.taken(daemon, space, [ref], by="person", change=line)


def test_what_the_person_took_out_does_not_come_back(daemon: Daemon, engine: kit.Script) -> None:
    space = kit.made(daemon)
    kit.filled(daemon, space, engine)
    kinds.taken(
        daemon, space, ["step:chairs"], by="person", change=kit.line_of(daemon, space, by="person", words="")
    )
    fill.start(daemon, space)
    assert "step:chairs" not in held(daemon, space)


# --- a stop, a restart, a window that is closed ---------------------------------------------------


def test_a_stop_in_the_middle_keeps_what_is_in_and_goes_on_from_there(
    daemon: Daemon, engine: kit.Script
) -> None:
    space = kit.made(daemon)
    engine.before = lambda p: fill.stop(daemon, space) and None if p == "reads" else None
    fill.put(daemon, space, kit.rows(daemon, space, engine), kit.TALK)
    fill.sign(daemon, space)
    view = fill.view(daemon, space)
    assert view["state"] == "stopped" and "reason_code" not in view
    assert held(daemon, space)["step:show"]["what"] == "The show"
    assert "paid" not in held(daemon, space)["person:anna"]
    engine.before = lambda _p: None
    assert fill.start(daemon, space)["state"] == "done"
    assert held(daemon, space)["person:anna"]["paid"] is True
    assert engine.parts() == ["rows", "reads", "reads"]


def test_a_restart_in_the_middle_loses_nothing_and_says_so(daemon: Daemon, engine: kit.Script) -> None:
    space = kit.made(daemon)
    fill.put(daemon, space, kit.rows(daemon, space, engine), kit.TALK)
    now = kit.row(daemon, space)
    now.state, now.body["run"] = "running", "run_before"  # as the app left it when it was closed
    state.put(daemon.store, space, now)
    view = fill.view(daemon, space)
    assert view["state"] == "stopped" and view["reason_code"]["code"] == "fill.stopped.closed"
    assert part(view, "step")["lines"] == 2
    assert fill.start(daemon, space)["state"] == "done"
    assert held(daemon, space)["person:anna"]["paid"] is True


def test_it_goes_on_while_nobody_looks_and_the_person_can_work_meanwhile(
    daemon: Daemon, engine: kit.Script, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(fill, "RUNNER", fill._thread)
    asked, go = threading.Event(), threading.Event()

    def wait(_part: str) -> None:
        asked.set()
        assert go.wait(5)

    space = kit.made(daemon)
    fill.put(daemon, space, kit.rows(daemon, space, engine), kit.TALK)
    engine.before = wait
    headers = {"Authorization": f"Bearer {TOKEN}"}
    with TestClient(create_app(daemon, token=TOKEN), headers=headers) as window:
        got = window.post(f"/spaces/{space}/fill").json()
        assert got["state"] == "running" and asked.wait(5)
        put(daemon, space, "step:show", {"what": "The great show"})  # nothing waits for her
        thread = fill._live[(id(daemon.store), space)].thread
        go.set()
        assert thread is not None
        thread.join(5)
        assert window.get(f"/spaces/{space}/fill").json()["state"] == "done"
    now = held(daemon, space)
    assert now["step:show"]["what"] == "The great show" and now["person:anna"]["paid"] is True


@pytest.mark.parametrize("kept", [True, False])
def test_the_work_waits_for_the_signature_to_be_written(
    disk: Daemon, engine: kit.Script, monkeypatch: pytest.MonkeyPatch, kept: bool
) -> None:
    monkeypatch.setattr(fill, "RUNNER", fill._thread)
    space = kit.made(disk)
    talk = {"sentence": "I run a workshop. Thirty places at most.", "answers": []}
    monkeypatch.setattr(state, "talk", lambda _store, _space: talks.of(talk))
    thread = None
    try:
        with disk.store.tx():
            fill.sign(disk, space)
            thread = fill._live[(id(disk.store), space)].thread
            time.sleep(0.2)
            if not kept:
                raise RuntimeError("the signature did not hold")
    except RuntimeError:
        pass
    assert thread is not None
    thread.join(5)
    assert ("value:places" in held(disk, space)) is kept
    assert (state.get(disk.store, space) is not None) is kept


def test_closing_the_app_ends_it(daemon: Daemon, engine: kit.Script, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(fill, "RUNNER", fill._thread)
    asked, go = threading.Event(), threading.Event()
    engine.before = lambda _p: (asked.set(), go.wait(5), None)[-1]
    space = kit.made(daemon)
    fill.put(daemon, space, kit.rows(daemon, space, kit.Script()), kit.TALK)
    fill.start(daemon, space)
    assert asked.wait(5)
    threading.Timer(0.05, go.set).start()
    fill.shutdown(daemon)
    assert not fill._live
    assert "paid" not in held(daemon, space)["person:anna"]


@pytest.mark.parametrize("end", ["erased", "undone"])
def test_nothing_is_written_into_what_is_gone(daemon: Daemon, engine: kit.Script, end: str) -> None:
    space = kit.made(daemon)
    line = fill.put(daemon, space, kit.rows(daemon, space, engine), kit.TALK)

    def gone(_part: str) -> None:
        if end == "erased":
            daemon.store.run("DELETE FROM fills WHERE space_id = ?", (space,))
        else:
            kinds.back(daemon, space, line)
            state.take_back(daemon.store, space, line)

    engine.before = gone
    before = set(held(daemon, space))
    fill.sign(daemon, space)
    now = held(daemon, space)
    assert "paid" not in now.get("person:anna", {})
    assert set(now) == (before if end == "erased" else set())


# --- what is asked --------------------------------------------------------------------------------


def test_she_asks_for_what_a_signed_answer_lacks_and_not_more_than_two(
    daemon: Daemon, engine: kit.Script
) -> None:
    space = kit.made(daemon)
    assert [a["value"] for a in fill.view(daemon, space)["asks"]] == ["places", "price"]
    kit.filled(daemon, space, engine)
    asks = fill.view(daemon, space)["asks"]
    assert [(a["value"], a["label"]) for a in asks] == [
        ("price", "price of a place"),
        ("rent", "rent of the hall"),
    ]
    put(daemon, space, "value:price", {"value": 40})
    put(daemon, space, "value:rent", {"value": 200})
    assert fill.view(daemon, space)["asks"] == []


def test_a_part_that_holds_nothing_says_so_in_a_sentence(daemon: Daemon, engine: kit.Script) -> None:
    space = kit.made(daemon)
    engine.says["rows"] = {"values": {"places": {"is": 30, "from": "t1"}}, "records": []}
    kit.filled(daemon, space, engine)
    empty = part(fill.view(daemon, space), "person")
    assert empty["state"] == "ask" and empty["reason_code"]["code"] == "fill.part.none"


def test_a_project_that_was_never_signed_has_nothing_to_fill(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Empty"})["id"]
    assert fill.start(daemon, space)["parts"] == []
    assert state.get(daemon.store, space) is None


def _family() -> Any:
    own: Any = kit.workshop()
    asked = {
        "key": "reply",
        "label": "reply",
        "type": "choice",
        "choices": ["to ask", "answered"],
        "start": "to ask",
    }
    helps = {"key": "helps", "label": "helps", "type": "yes_no"}
    own["kinds"][0]["fields"] += [asked, helps]
    return own


@pytest.mark.parametrize("until", [None, "2027-05-08", kit.DAY])
def test_nobody_who_must_not_know_gets_an_open_question(
    daemon: Daemon, engine: kit.Script, until: str | None
) -> None:
    engine.says["rows"] = {
        "records": [
            {"kind": "person", "key": "anna", "fields": {"name": "Anna", "reply": "to ask"}, "from": "t3"},
            {"kind": "person", "key": "ben", "fields": {"name": "Ben"}, "from": "t3"},
            {
                "kind": "person",
                "key": "p3",
                "fields": {"name": "Carl", "reply": "to ask"},
                "draft": ["name", "reply"],
            },
        ]
    }
    engine.says["reads"] = {"claims": [], "relied": []}
    secret: Any = [
        {"who": w, "what": "the show", **({"until": until} if until else {})} for w in ("ANNA", "Ben")
    ]
    space = kit.made(daemon, _family())
    fill.put(daemon, space, kit.rows(daemon, space, engine), kit.TALK, kept_from=secret)
    over = until == kit.DAY  # from that day on they may know
    for again in (False, True):
        there = kit.all_of(daemon, space)
        for who in ("person:anna", "person:ben"):
            assert ("reply" in there[who]["fields"]) == over, (who, again)
        assert there["person:p3"]["fields"]["reply"] == "to ask"
        assert there["person:anna"]["fields"]["name"] == "Anna"
        if not again:
            fill.sign(daemon, space)  # signed, it reads on, and knows it still


def test_what_they_told_of_somebody_who_must_not_know_stands(daemon: Daemon, engine: kit.Script) -> None:
    """Only what is open goes: what was said stays, and what a file says of them comes in with no question."""
    space = kit.made(daemon, _family())
    now = state.Row("running", state.fresh("", [], [{"who": "Anna", "what": "the show"}]), 1, "")
    row: Any = {"kind": "person", "key": "anna", "fields": {"name": "Anna", "reply": "answered"}}
    putting.write(daemon, space, now, [row], "person", {})
    assert held(daemon, space)["person:anna"] == {"name": "Anna", "reply": "answered"}
    ben: Any = {"kind": "person", "key": "ben", "fields": {"name": "Anna", "reply": "to ask"}}
    putting.write(daemon, space, now, [ben], "file:fil_1", {})
    putting.write(daemon, space, now, [{**ben, "fields": {"helps": False}}], "model", {})
    assert held(daemon, space)["person:ben"] == {"name": "Anna"}

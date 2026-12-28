"""What changed is ended, not deleted: never told as current, found by who asks outright, taken back with one
press, and gone with its fact (ADR 0137)."""

from __future__ import annotations

import json
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import export, turn
from athena.app import Daemon
from athena.contracts import MEMORY_UNDO_S
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.memory import LOCAL, Source, likeness
from athena.routines import host
from memory_kit import Clock, holders, later, word
from partner_kit import Script, project, say
from taint_kit import live

OLD, NEW = "The dentist is on Tuesday at nine", "The dentist is on Friday at eleven"


def remember(daemon: Daemon, space: str, text: str, **more: Any) -> Any:
    with live() as source:
        return turn.dispatch(daemon, space, ToolCall("r", "remember", {"text": text, **more}), source=source)


def ask(daemon: Daemon, space: str, words: str) -> str:
    with live() as source:
        call = ToolCall("c", "recall", {"query": words})
        return str(turn.dispatch(daemon, space, call, source=source).result)


def row(daemon: Daemon, mem_id: str) -> tuple[Any, ...]:
    """Every column of it, and its place in the order."""
    return tuple(daemon.store.query("SELECT rowid, * FROM memory WHERE id = ?", (mem_id,))[0])


def told(daemon: Daemon, text: str, space: str = "") -> str:
    engine = Script()
    say(daemon, engine, text, space)
    return engine.system()


def test_a_changed_fact_is_never_before_her_again_and_recall_says_what_held(daemon: Daemon) -> None:
    space = project(daemon, "Mila")
    old = daemon.memory.write_fact(space, OLD)
    done = remember(daemon, space, NEW, replaces=old["id"])
    assert done.card is None
    system = told(daemon, "when is the dentist, Tuesday?", space)
    assert NEW in system and OLD not in system
    said = ask(daemon, space, "dentist")
    current, _, past = said.partition("These held once")
    assert NEW in current and OLD not in current
    assert f"now: [{done.events[0]['memory']['id']}] {NEW}) {OLD}" in past and "(held 20" in past


def test_a_fact_that_was_wrong_is_deleted_as_before(daemon: Daemon) -> None:
    old = daemon.memory.write_fact("", OLD, personal=True)
    remember(daemon, "", NEW, replaces=old["id"], because="was_wrong")
    assert OLD not in ask(daemon, "", "dentist")
    assert [r["id"] for r in daemon.memory.forgotten("")] == [old["id"]]


def test_the_past_keeps_the_wall_of_its_fact(daemon: Daemon) -> None:
    relay, garden = project(daemon, "Relay"), project(daemon, "Garden")
    mine = daemon.memory.write_fact("", OLD, personal=True)
    now = remember(daemon, "", NEW, replaces=mine["id"]).events[0]["memory"]["id"]
    assert OLD in ask(daemon, "", "dentist") and OLD not in ask(daemon, relay, "dentist")
    daemon.memory.move("", now, relay)
    assert OLD in ask(daemon, relay, "dentist")
    assert OLD not in ask(daemon, garden, "dentist") and OLD not in ask(daemon, "", "dentist")
    daemon.memory.make_core(relay, now)
    assert OLD in ask(daemon, garden, "dentist")


def test_forgetting_takes_the_past_along_and_restoring_brings_both_back(daemon: Daemon) -> None:
    first = daemon.memory.write_fact("", OLD)
    second = remember(daemon, "", NEW, replaces=first["id"]).events[0]["memory"]["id"]
    third = remember(daemon, "", "The dentist is in May", replaces=second).events[0]["memory"]["id"]
    before = ask(daemon, "", "dentist")
    assert OLD in before and before.count(f"now: [{third}]") == 2  # however often it changed since
    daemon.memory.delete("", third)
    assert ask(daemon, "", "dentist") == "Nothing found."
    daemon.memory.restore("", third)
    assert ask(daemon, "", "dentist") == before


@pytest.mark.parametrize("how", ["forget", "erase"])
def test_no_word_of_the_past_is_left_in_any_file(tmp_path: Path, how: str) -> None:
    daemon = Daemon.open(tmp_path)
    daemon.memory._now = Clock()
    space, secret = project(daemon, "Mila"), word()
    old = daemon.memory.write_fact(space, f"the gate code is {secret}")
    asked = {"text": "the gate code is on paper", "replaces": old["id"]}
    say(daemon, Script([ToolCall("r", "remember", asked)], "Done."), "it is on paper now", space)
    (now,) = daemon.memory.page(space, "fact", 5)["rows"]
    assert holders(tmp_path, secret) and secret not in str(daemon.memory.forgotten(space))
    if how == "forget":
        daemon.memory.delete(space, now["id"])
        later(daemon, timedelta(seconds=MEMORY_UNDO_S + 1))
        host.sweep(daemon)
        assert secret not in str([tuple(r) for r in daemon.store.query("SELECT parts FROM turns")])
        assert daemon.memory.receive({"id": old["id"], "kind": "fact", "text": "x", "created": T}) == LOCAL
    else:
        daemon.spaces.erase(space)
    assert daemon.store.query("SELECT 1 FROM memory_was") == []
    assert holders(tmp_path, secret) == []
    daemon.store.close()


T = "2026-12-01T10:00:00Z"


def test_the_export_takes_the_past_of_what_is_kept_and_not_of_what_was_deleted(tmp_path: Path) -> None:
    daemon = Daemon.open(tmp_path)
    kept, gone = daemon.memory.write_fact("", OLD), daemon.memory.write_fact("", "The boiler is old")
    remember(daemon, "", NEW, replaces=kept["id"])
    new = remember(daemon, "", "The boiler is new", replaces=gone["id"]).events[0]["memory"]["id"]
    daemon.memory.delete("", new)
    only = export.ONLY["memory_was"]
    found = daemon.store.query(f"SELECT id FROM memory_was WHERE {only}")
    assert [r["id"] for r in found] == [kept["id"]]
    daemon.store.close()


def test_a_paired_computer_withdraws_what_ended_and_never_brings_it_back(daemon: Daemon) -> None:
    old = daemon.memory.write_fact("", OLD)
    theirs = daemon.memory.replicable(old["id"])
    assert theirs is not None
    remember(daemon, "", NEW, replaces=old["id"], **{"for": "everywhere"})
    (mark,) = daemon.memory.marks_page(None, None, 10)
    assert (mark["id"], mark["why"]) == (old["id"], "corrected")
    assert daemon.memory.replicable(old["id"]) is None
    assert daemon.memory.receive(theirs) == LOCAL


# --- she is told what sounds alike ---------------------------------------------------------------------


def test_she_is_told_the_id_and_what_sounds_alike_and_still_stands(daemon: Daemon) -> None:
    space = project(daemon, "Mila")
    long = (
        "The dentist appointment for Mila is on Tuesday the fourteenth at half past two with Doctor "
        "Novak in the clinic by the river, bring the blue card"
    )
    old = daemon.memory.write_fact(space, long)
    other = daemon.memory.write_fact(space, "The piano teacher is called Ivana")
    daemon.memory.write_fact("", "Every dentist needs a card")  # another reach: not one she could end here
    done = remember(daemon, space, "The dentist is on Friday")
    new = done.events[0]["memory"]["id"]
    assert f"Kept as [{new}]." in done.result and f"[{old['id']}]" in done.result
    assert other["id"] not in done.result and "Every dentist" not in done.result
    assert likeness("The dentist is on Friday", long) == likeness(long, "The dentist is on Friday") >= 0.5
    # the same words again, naming it: nothing is kept twice, the old one only ends
    again = remember(daemon, space, "The dentist is on Friday", replaces=old["id"])
    lines = {r["line"] for r in daemon.memory.page(space, "fact", 9)["rows"]}
    assert lines == {"The dentist is on Friday", "The piano teacher is called Ivana"}
    assert again.events[0]["memory"]["was"]["id"] == old["id"]


def test_a_changed_wish_holds_as_the_old_one_did(daemon: Daemon) -> None:
    old = daemon.memory.write_fact("", "Never before ten", always=True)
    kept = remember(daemon, "", "Never before eleven", replaces=old["id"])
    assert [r["line"] for r in daemon.memory.standing("")] == ["Never before eleven"]
    done = remember(
        daemon, "", "Before eleven is fine", replaces=kept.events[0]["memory"]["id"], always=False
    )
    assert done.card is None and daemon.memory.standing("") == []


def test_from_outside_she_ends_a_fact_of_the_project_she_names(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    old = daemon.memory.write_fact(relay, OLD)
    assert remember(daemon, "", NEW, replaces=old["id"]).refused  # not without its name
    done = remember(daemon, "", NEW, replaces=old["id"], **{"for": "Relay"})
    assert done.events[0]["memory"]["space_id"] == relay
    assert [r["line"] for r in daemon.memory.kept(relay)] == [NEW]


# --- taking it back ------------------------------------------------------------------------------------


def undo(client: TestClient, space: str, memory: dict[str, Any]) -> Any:
    body = {"was": memory["was"]["id"]} if "was" in memory else {}
    return client.post(f"/spaces/{space or 'core'}/memory/{memory['id']}/undo", json=body)


def test_one_press_takes_back_what_she_replaced_byte_for_byte(daemon: Daemon, client: TestClient) -> None:
    space = project(daemon, "Mila")
    source = Source(by="person", turn_id="turn_old", card_id="card_old", read="the page on example.com")
    old = daemon.memory.write_fact(space, OLD, source=source, always=True)
    before = row(daemon, old["id"])
    engine = Script([ToolCall("r", "remember", {"text": NEW, "replaces": old["id"]})], "Noted.")
    events = say(daemon, engine, "it is on Friday now", space)
    memory = next(e["memory"] for e in events if e["type"] == "tool")
    assert (memory["line"], memory["was"]) == (NEW, {"id": old["id"], "line": OLD})

    done = undo(client, space, memory)
    assert done.status_code == 200 and done.json()["undone"] is True and done.json()["row"]["id"] == old["id"]
    assert row(daemon, old["id"]) == before
    assert daemon.store.query("SELECT 1 FROM memory_was") == []
    assert [r["line"] for r in daemon.memory.page(space, "fact", 9)["rows"]] == [OLD]
    parts = json.loads(
        daemon.store.query("SELECT parts FROM turns WHERE parts LIKE '%remember%'")[0]["parts"]
    )
    assert next(p["memory"]["undone"] for p in parts if p["kind"] == "tool") is True

    assert undo(client, space, memory).json() == {"id": memory["id"], "undone": False}  # nothing more
    assert row(daemon, old["id"]) == before


def test_a_fact_she_only_kept_is_taken_back_and_nothing_else(daemon: Daemon, client: TestClient) -> None:
    other = daemon.memory.write_fact("", "The rent is 900 euros", personal=True)
    memory = remember(daemon, "", NEW).events[0]["memory"]
    assert undo(client, "", memory).json() == {"id": memory["id"], "undone": True}
    assert [r["id"] for r in daemon.memory.kept("")] == [other["id"]]
    assert undo(client, "", memory).json()["undone"] is False


def test_what_a_wrong_fact_was_comes_back_too(daemon: Daemon, client: TestClient) -> None:
    old = daemon.memory.write_fact("", OLD)
    before = row(daemon, old["id"])
    done = remember(daemon, "", NEW, replaces=old["id"], because="was_wrong")
    undo(client, "", done.events[0]["memory"])
    assert row(daemon, old["id"]) == before
    assert daemon.memory.marks_page(None, None, 9)[0]["id"] != old["id"]  # a paired computer keeps its copy


def test_a_fact_that_stood_already_stays_when_what_it_ended_comes_back(
    daemon: Daemon, client: TestClient
) -> None:
    old = daemon.memory.write_fact("", "Never before ten", always=True, personal=True)
    first = remember(daemon, "", "Never before eleven")
    second = remember(daemon, "", "Never before eleven", replaces=old["id"])
    assert second.events[0]["memory"]["always"] is True
    undo(client, "", second.events[0]["memory"])
    rows = {r["line"]: "always" in r for r in daemon.memory.kept("")}
    assert rows == {"Never before ten": True, "Never before eleven": False}
    assert undo(client, "", first.events[0]["memory"]).json()["undone"] is True


@pytest.mark.parametrize("since", ["edited", "moved", "replaced", "forgotten"])
def test_a_fact_changed_since_is_not_taken_back_and_that_is_said(
    daemon: Daemon, client: TestClient, since: str
) -> None:
    relay = project(daemon, "Relay")
    old = daemon.memory.write_fact("", OLD)
    memory = remember(daemon, "", NEW, replaces=old["id"]).events[0]["memory"]
    if since == "edited":
        daemon.memory.edit("", memory["id"], "The dentist is on Friday at noon")
    elif since == "moved":
        daemon.memory.move("", memory["id"], relay)
    elif since == "replaced":
        remember(daemon, "", "The dentist is in May", replaces=memory["id"])
    else:
        daemon.memory.delete("", memory["id"])
    before = [tuple(r) for r in daemon.store.query("SELECT * FROM memory")]
    refused = undo(client, "", memory)
    assert refused.status_code == 409 and refused.json()["reason_code"]["code"] == "memory.undo.changed"
    assert [tuple(r) for r in daemon.store.query("SELECT * FROM memory")] == before


def test_a_page_says_what_held_before(daemon: Daemon, client: TestClient) -> None:
    old = daemon.memory.write_fact("", OLD)
    remember(daemon, "", NEW, replaces=old["id"])
    (kept,) = client.get("/spaces/core/memory?kind=fact").json()["rows"]
    assert kept["was"]["line"] == OLD and kept["was"]["since"] == old["created"] <= kept["was"]["until"]
    with pytest.raises(ApiError):
        daemon.memory.take_back("", kept["id"], 5)


# --- an exchange ---------------------------------------------------------------------------------------


def test_an_exchange_keeps_the_persons_words_and_how_her_reply_ends(daemon: Daemon) -> None:
    asked = "Listen. " + "and then " * 120 + "the key is under the pot"
    reply = "First: " + "well, " * 400 + "so we agreed on Friday."
    say(daemon, Script(reply), asked)
    (kept,) = daemon.store.query("SELECT text FROM memory WHERE kind = 'episode'")
    assert "the key is under the pot" in kept["text"]
    assert kept["text"].endswith("so we agreed on Friday.")
    assert "Athena: First:" in kept["text"] and turn.LEFT_OUT in kept["text"]
    assert len(kept["text"]) < 3000


def test_an_exchange_written_before_is_still_known_from_the_history(daemon: Daemon) -> None:
    asked, reply = "heron " * 200, "weir " * 300
    say(daemon, Script(reply), asked)
    old = f"Person: {asked[:600]}\nAthena: {reply.strip()[:600]}"
    daemon.store.run("UPDATE memory SET text = ? WHERE kind = 'episode'", (old,))
    assert "### From memory" not in told(daemon, "the heron?")

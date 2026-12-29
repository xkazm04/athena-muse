"""What Home, the lists of projects and her first word make of the days on a page (ADR 0188)."""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import UTC
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import called, clock, home, pending
from athena.app import Daemon
from athena.contracts import HomeView, OwnSet
from athena.own import kinds
from athena.pages import store as pages
from athena.pages import versions
from athena.partner import nudges, opening
from athena.report import compute
from own_kit import line, on, put
from shape_kit import conforms
from store_kit import selects

DAY = "2027-01-11"


def tasks(**done: Any) -> OwnSet:
    fields: list[Any] = [
        {"key": "name", "label": "what", "type": "words"},
        {"key": "due", "label": "by", "type": "day"},
        {"key": "done", "label": "done", "type": "yes_no", **done},
    ]
    kind: Any = {"key": "task", "name": "task", "plural": "tasks", "title": "name", "fields": fields}
    todo: Any = {
        "key": "todo",
        "label": "To do",
        "kind": "task",
        "where": [{"field": "done", "is_not": True}],
        "order": [{"by": "due"}],
    }
    return {"rev": 0, "language": "en", "kinds": [kind], "values": [], "figures": [], "lists": [todo]}


@pytest.fixture(autouse=True)
def _here(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:

    monkeypatch.setattr(compute, "ZONE", UTC)
    on(monkeypatch, "2027-01-02")
    yield


def project(daemon: Daemon, name: str = "Exams", own: OwnSet | None = None, **due: str) -> str:
    space = daemon.spaces.create({"name": name})["id"]
    kinds.put_set(daemon, space, own or tasks(), by="athena", words="", change=line(daemon, space))
    for key, day in due.items():
        put(daemon, space, f"task:{key}", {"name": key.title(), "due": day})
    return space


def look(daemon: Daemon) -> HomeView:
    view = home.view(daemon)
    conforms(view, HomeView)
    assert sum(view["waits_in"].values()) == view["waits_total"]
    counts = pending.counts_all(daemon, clock.now())
    assert {i: c["total"] for i, c in counts.items()} == view["waits_in"]
    for space_id, count in counts.items():
        assert pending.view(daemon, space_id, clock.now())["counts"] == count
    return view


def test_things_of_one_day_are_one_and_the_first_can_be_answered(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(daemon, law=DAY, ring=DAY, later="2027-03-01")
    on(monkeypatch, DAY)
    [wait] = look(daemon)["waits"]
    assert (wait["kind"], wait["when"], wait["n"], wait["title"]) == ("day", "today", 2, "Law")
    [done] = wait["answers"]
    assert done["says"] == "done"
    acted = pages.act(daemon, space, {"n": 0, "put": [done["row"]], "says": "Done"})
    [wait] = look(daemon)["waits"]
    assert (wait["n"], wait["title"]) == (1, "Ring")
    pages.undo(daemon, space, acted["change"])
    assert look(daemon)["waits"][0]["n"] == 2


def test_a_page_says_whether_it_still_holds_a_record(daemon: Daemon, client: TestClient) -> None:
    space = project(daemon, law=DAY)
    assert called.there(daemon, space, "task:law")
    pages.act(daemon, space, {"n": 0, "remove": ["task:law"], "says": "Out"})
    for ref in ("task:law", "exam:law", "task", ""):
        assert not called.there(daemon, space, ref)
    asked = {"space_id": space, "ref": "task:law"}
    assert client.get("/home/there", params=asked).json() == {"there": False}
    assert client.get("/home/there", params={**asked, "space_id": "spc_no"}).status_code == 404


def test_tomorrow_comes_next_by_day_and_waits_from_the_evening_on(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    project(daemon, law=DAY)
    on(monkeypatch, "2027-01-10", hour=called.EVENING_FROM - 1)
    view = look(daemon)
    assert view["waits"] == [] and [(m["kind"], m["title"]) for m in view["next"]] == [("day", "Law")]
    on(monkeypatch, "2027-01-10", hour=called.EVENING_FROM)
    view = look(daemon)
    assert view["next"] == [] and view["waits"][0]["when"] == "tomorrow"
    assert "answers" not in view["waits"][0]


def test_what_is_kept_from_somebody_is_told_without_a_word_of_it(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(daemon, "Mum's birthday", watch=DAY)
    body = {"ready": True, "ours": [], "promise": {"kept_from": [{"who": "Mum", "what": "Watch"}]}}
    daemon.store.run(
        "INSERT INTO page_runs(space_id, state, body, started) VALUES (?, 'running', ?, ?)",
        (space, json.dumps(body), clock.now_iso()),
    )
    for day in ("2027-01-10", DAY, "2027-01-20"):
        on(monkeypatch, day)
        view = look(daemon)
        told = json.dumps([view["waits"], view["next"], pending.view(daemon, space, clock.now())["items"]])
        assert "atch" not in told and "sealed" in told
        assert "answers" not in told


def test_after_weeks_away_what_is_behind_is_one_thing(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    for n in range(4):
        project(daemon, f"P{n}", **{f"t{i}": f"2027-01-{5 + i:02}" for i in range(10)})
    project(daemon, "Exams", law="2027-01-25")
    on(monkeypatch, "2027-01-25")
    view = look(daemon)
    today, behind = view["waits"]
    assert today["title"] == "Law"
    assert (behind["n"], behind["spaces"], behind["day"], behind["title"]) == (40, 4, "2027-01-05", "")
    assert [r["day"] for r in behind["rest"]][:5] == ["2027-01-14"] * 4 + ["2027-01-13"]
    on(monkeypatch, "2027-04-01")  # long behind: the page has it, Home leaves it
    assert look(daemon)["waits"] == []


def drafts(daemon: Daemon, space: str, **due: str) -> None:
    for key, day in due.items():
        fields = {"name": key.title(), "due": day}
        put(daemon, space, f"task:{key}", fields, by="athena", origin="model")


def test_what_she_only_drafted_is_told_as_hers_and_never_as_behind(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(daemon)
    drafts(daemon, space, plan=DAY)
    on(monkeypatch, "2027-01-10")
    assert [(m["title"], m["drafted"]) for m in look(daemon)["next"]] == [("Plan", True)]
    on(monkeypatch, "2027-01-10", hour=called.EVENING_FROM)
    assert (look(daemon)["waits"][0]["when"], look(daemon)["waits"][0]["drafted"]) == ("tomorrow", True)
    on(monkeypatch, DAY)
    [wait] = look(daemon)["waits"]
    assert (wait["when"], wait["title"], wait["drafted"]) == ("today", "Plan", True)
    [item] = pending.view(daemon, space, clock.now())["items"]
    assert item["line"] == "On its page, drafted by Athena for today: Plan."
    on(monkeypatch, "2027-01-12")
    assert look(daemon)["waits"] == []
    # one thing done in that row, and its day is theirs
    acted = pages.act(
        daemon,
        space,
        {"n": 0, "put": [{"kind": "task", "key": "plan", "fields": {"name": "Our plan"}}], "says": "x"},
    )
    [wait] = look(daemon)["waits"]
    assert (wait["kind"], wait["title"]) == ("behind", "Our plan")
    pages.undo(daemon, space, acted["change"])
    assert look(daemon)["waits"] == []


def test_what_she_drafted_steps_aside_for_what_is_theirs(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(daemon, law=DAY)
    drafts(daemon, space, plan=DAY, more=DAY)
    drafts(daemon, project(daemon, "Garden"), hedge=DAY, lawn=DAY)
    on(monkeypatch, "2027-01-10", hour=called.EVENING_FROM)
    assert [(w["title"], w["n"]) for w in look(daemon)["waits"]] == [("Law", 1)]
    on(monkeypatch, DAY)
    first, second = look(daemon)["waits"]
    assert (first["title"], first["n"], "drafted" in first) == ("Law", 1, False)
    assert (second["title"], second["n"], second["drafted"]) == ("Hedge", 2, True)


def test_what_is_behind_stands_after_every_day_that_is_there(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    project(daemon, "Garden", old="2027-01-05")
    for n in range(3):
        project(daemon, f"P{n}", a=DAY)
    on(monkeypatch, DAY)
    assert [w["kind"] for w in look(daemon)["waits"]] == ["day", "day", "day", "behind"]


def test_a_page_begins_on_its_first_day(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space = project(daemon, law=DAY)
    on(monkeypatch, "2027-01-13")
    assert look(daemon)["waits"][0]["kind"] == "behind"
    promise: Any = {"reads": {"task": ["name", "due", "done"]}, "changes": {}}
    new = versions.add(daemon, space, "<main></main>", promise, by="athena", asked="")
    versions.use(daemon, space, new["n"])
    assert look(daemon)["waits"] == []


def test_a_need_and_a_closed_project_call_nobody(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space = project(daemon, law=DAY)
    on(monkeypatch, DAY)
    for phase in ("delivered", "closed"):
        daemon.spaces.set_phase(space, phase)
    assert look(daemon)["waits"] == []


def test_a_careful_answer_is_only_opened(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    project(daemon, own=tasks(careful=True), dose=DAY)
    on(monkeypatch, DAY)
    assert "answers" not in look(daemon)["waits"][0]


def test_reads_do_not_grow_and_a_broken_set_takes_nothing_down(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    spaces = [project(daemon, f"P{n}", a=DAY) for n in range(2)]
    on(monkeypatch, DAY)

    def reads() -> int:
        called._read.clear()
        with selects(daemon.store.db) as seen:
            assert len(called.lines(daemon, clock.now())) == len(spaces)
        return len(seen)

    few = reads()
    on(monkeypatch, "2027-01-02")
    spaces += [project(daemon, f"Q{n}", a=DAY) for n in range(10)]
    on(monkeypatch, DAY)
    assert reads() == few
    daemon.store.run("UPDATE own_kinds SET spec = 'x' WHERE space_id = ?", (spaces[0],))
    called._read.clear()
    assert len(called.lines(daemon, clock.now())) == len(spaces) - 1


def test_her_first_word_names_the_project_and_nothing_on_its_page(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(daemon, law=DAY, ring="2027-01-12")
    daemon.settings.set_manner({"checkins": "often"})
    on(monkeypatch, DAY, hour=9)
    put(daemon, space, "task:far", {"name": "Far", "due": "2027-05-01"})  # used today: it is not silent
    said = opening.open_day(daemon)["turn"]["text"]
    assert "Exams: something on its page has its day today." in said and "Law" not in said

    def spoken() -> list[str]:
        rows = daemon.store.query("SELECT text FROM turns WHERE space_id = '' ORDER BY rowid")
        return [r["text"] for r in rows if "tomorrow" in r["text"] or "Law" in r["text"]]

    on(monkeypatch, DAY, hour=15)
    nudges.tick(daemon)
    assert spoken() == []
    on(monkeypatch, DAY, hour=18)
    assert nudges.tick(daemon)
    assert spoken() == ["Exams: something on its page has its day tomorrow."]
    on(monkeypatch, DAY, hour=21)
    nudges.tick(daemon)
    assert len(spoken()) == 1


def test_she_does_not_speak_up_for_a_day_that_is_only_her_idea(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(daemon, far="2027-05-01")
    drafts(daemon, space, plan=DAY, next="2027-01-12")
    daemon.settings.set_manner({"checkins": "often"})
    on(monkeypatch, DAY, hour=9)
    assert "on its page" not in opening.open_day(daemon)["turn"]["text"]
    for hour in (15, 18, 21):
        on(monkeypatch, DAY, hour=hour)
        nudges.tick(daemon)
    told = [r["text"] for r in daemon.store.query("SELECT text FROM turns WHERE space_id = ''")]
    assert not any("on its page" in text for text in told)

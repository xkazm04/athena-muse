"""ADR NEXT-pa: what the talk outside any project is about. Both turns of an exchange say it, it holds for a
while, the person corrects it and its memory goes along, and her instructions list the day so far without a
word that was said."""

from __future__ import annotations

import sys
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import turn
from athena.app import Daemon
from athena.contracts import Focus, Turn
from athena.engine import EngineError
from athena.partner import focus
from athena.usage.params import Params
from partner_kit import (
    ABOUT_ALL,
    ABOUT_FREE,
    Script,
    about,
    handed,
    heard,
    last,
    nudge,
    opening,
    pin,
    project,
    say,
)

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import partner_focus


def told(daemon: Daemon, name: str | None, text: str = "a word", reply: str = "Yes.") -> tuple[Turn, Turn]:
    """One exchange, marked by its name; None writes no marker."""
    say(daemon, Script(f"<about>{name}</about>\n{reply}" if name else reply), text)
    return last(daemon)


def episode(daemon: Daemon, asked: Turn) -> dict[str, Any]:
    (row,) = daemon.store.query("SELECT * FROM memory WHERE turn_id = ? AND kind = 'episode'", (asked["id"],))
    return dict(row)


# --- what it is now -----------------------------------------------------------------------------------


def test_both_turns_say_what_the_exchange_was_about(client: TestClient, daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    marks: tuple[tuple[str | None, Focus | None], ...] = (
        ("just talking", ABOUT_FREE),
        ("all projects", ABOUT_ALL),
        ("something new", {"kind": "new"}),
        ("Relay", about(relay)),
        (None, None),
    )
    for name, says in marks:
        for t in told(daemon, name):
            assert t.get("focus") == says and ("focus" in t) is (says is not None)
        view = client.get("/partner").json()
        assert view.get("focus") == says and ("focus" in view) is (says is not None)
    listed = client.get("/conversation").json()["turns"]
    assert [t.get("focus") for t in listed[-4:]] == [about(relay)] * 2 + [None] * 2


def test_it_is_the_last_replys_for_as_long_as_the_setting_says(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    relay = project(daemon, "Relay")
    hands = pin(monkeypatch)
    assert focus.current(daemon) is None
    told(daemon, "Relay")
    hands.later(minutes=240)
    assert focus.current(daemon) == about(relay)
    hands.later(seconds=1)
    assert focus.current(daemon) is None
    told(daemon, "Relay")
    told(daemon, None)  # not sure: never the exchange before it
    assert focus.current(daemon) is None


def test_a_reply_that_broke_off_and_a_closed_project_leave_it_open(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    told(daemon, "Relay")
    daemon.spaces.set_partner_sight(relay, False)
    assert focus.current(daemon) is None
    daemon.spaces.set_partner_sight(relay, True)
    assert focus.current(daemon) == about(relay)
    say(daemon, Script(["<about>Relay</about>\nWell", EngineError("the line dropped")]), "and?")
    assert "stopped" in last(daemon)[1] and focus.current(daemon) is None


def test_words_she_said_first_change_nothing(daemon: Daemon) -> None:
    """An opening, a nudge or how a handed task ended is a turn of hers nobody asked for. One that comes in
    the middle of a talk leaves what the talk is about; a real reply that does not say it does not."""
    relay, garden = project(daemon, "Relay"), project(daemon, "Garden")
    told(daemon, "Relay")
    for spoke in (nudge(garden, "Garden"), opening(garden, "Garden"), handed(garden, "Garden")):
        line = daemon.conversation.append("", "athena", "Garden: something.", parts=[spoke])
        daemon.store.run("UPDATE turns SET focus_space = ? WHERE id = ?", (garden, line["id"]))
        assert focus.current(daemon) == about(relay)
        assert daemon.conversation.exchange("", line["id"]) is None
    told(daemon, None)
    assert focus.current(daemon) is None


# --- what is remembered -------------------------------------------------------------------------------


def test_only_an_exchange_about_one_open_project_is_remembered_there(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    kept = {n: episode(daemon, told(daemon, n)[0])["about"] for n in ("just talking", "all projects", None)}
    assert set(kept.values()) == {None}
    assert episode(daemon, told(daemon, "Relay")[0])["about"] == relay
    daemon.spaces.set_core_recall(relay, False)
    asked, reply = told(daemon, "Relay")
    assert asked["focus"] == reply["focus"] == about(relay) and episode(daemon, asked)["about"] is None


def test_a_project_closed_or_erased_while_she_spoke_is_not_told(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    asked, reply = told(daemon, None)
    daemon.spaces.set_partner_sight(relay, False)
    assert focus.stamp(daemon, asked["id"], reply["id"], about(relay)) is None
    assert last(daemon)[1]["focus"] == about(relay)  # it was about it, so it goes when the project does
    daemon.spaces.erase(relay)
    asked, reply = told(daemon, None)
    assert focus.stamp(daemon, asked["id"], reply["id"], about(relay)) is None
    assert "focus" not in last(daemon)[1]


# --- the person says otherwise --------------------------------------------------------------------------


@pytest.mark.parametrize("by", [0, 1])  # either of its two turns names the exchange
def test_a_correction_moves_both_turns_and_the_memory_both_ways(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch, by: int
) -> None:
    relay, garden = project(daemon, "Relay"), project(daemon, "Garden")
    turns = told(daemon, None, "the heron piece drags", "It does.")
    told(daemon, "Relay", "another one")  # an exchange beside it, which stays as it is
    events = heard(monkeypatch, daemon)

    def finds(space: str) -> bool:
        return any("heron" in r["line"] for r in daemon.memory.recall(space, "heron piece"))

    def correct(to: Focus) -> list[str]:
        events.clear()
        answer = client.post("/partner/focus", json={"turn_id": turns[by]["id"], "focus": to})
        assert answer.status_code == 200 and answer.json()["id"] == turns[1]["id"]
        both = [daemon.conversation.get("", t["id"]) or {} for t in turns]
        assert [t.get("focus") for t in both] == [to, to] and answer.json()["focus"] == to
        return [e["space_id"] for e in events if e["type"] == "memory_changed"]

    assert not finds(relay)
    assert correct(about(relay)) == ["", relay] and finds(relay) and not finds(garden)
    assert correct(about(relay)) == []  # nothing changed
    assert correct(about(garden)) == sorted(["", relay, garden]) and finds(garden) and not finds(relay)
    assert correct(ABOUT_FREE) == ["", garden] and not finds(garden) and finds("")
    assert correct(ABOUT_ALL) == [] and episode(daemon, turns[0])["about"] is None
    assert last(daemon)[1]["focus"] == about(relay)


def test_a_correction_leaves_facts_where_she_was_told_to_keep_them(daemon: Daemon) -> None:
    """A personal fact never reaches a project, one for every project still does, and one already written into
    a project stays there: each was said of the fact, not of the talk."""
    relay, garden = project(daemon, "Relay"), project(daemon, "Garden")
    asked, reply = told(daemon, "Relay", "the heron piece")
    source = turn.Source(turn_id=asked["id"])
    facts = [
        daemon.memory.write_fact("", "heron one", source=source, personal=True),
        daemon.memory.write_fact("", "heron two", source=source),
        daemon.memory.write_fact(relay, "heron three", source=source),
    ]
    for to in (about(garden), ABOUT_FREE):
        focus.correct(daemon, {"turn_id": reply["id"], "focus": to})
        assert [daemon.memory.get(f["id"]) for f in facts] == facts
    assert [r["line"] for r in daemon.memory.recall(garden, "heron")] == ["heron two"]


def test_a_correction_reaches_the_trash_so_a_restored_exchange_comes_back_right(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    asked, reply = told(daemon, "Relay")
    row = daemon.memory.delete("", episode(daemon, asked)["id"])
    focus.correct(daemon, {"turn_id": reply["id"], "focus": ABOUT_FREE})
    assert "about" not in daemon.memory.restore("", row["id"]) and daemon.memory.recall(relay, "word") == []


def test_what_cannot_be_corrected_is_refused_and_changes_nothing(client: TestClient, daemon: Daemon) -> None:
    relay, shut = project(daemon, "Relay"), project(daemon, "Diary")
    daemon.spaces.set_partner_sight(shut, False)
    asked, reply = told(daemon, "Relay")
    say(daemon, Script("Hi."), "hello", relay)
    inside = last(daemon, relay)[1]
    app = daemon.conversation.append("", "app", "what waits?", app="Claude")
    answer = daemon.conversation.append("", "athena", "Nothing.", app="Claude", answers=app["id"])
    first = daemon.conversation.append("", "athena", "Good morning.")
    cases: list[tuple[Any, int]] = [
        ({}, 400),
        ({"turn_id": reply["id"]}, 400),
        ({"turn_id": 4, "focus": ABOUT_FREE}, 400),
        ({"turn_id": reply["id"], "focus": None}, 400),
        ({"turn_id": reply["id"], "focus": {"kind": "work"}}, 400),
        ({"turn_id": reply["id"], "focus": {"kind": ["free"]}}, 400),
        ({"turn_id": reply["id"], "focus": {"kind": "project"}}, 400),
        ({"turn_id": reply["id"], "focus": {"kind": "project", "space_id": None}}, 400),
        ({"turn_id": reply["id"], "focus": {"kind": "free", "space_id": relay}}, 400),
        ({"turn_id": reply["id"], "focus": about(shut)}, 404),
        ({"turn_id": reply["id"], "focus": about("spc_nowhere")}, 404),
        *[({"turn_id": t["id"], "focus": ABOUT_FREE}, 404) for t in (inside, app, answer, first)],
        ({"turn_id": "turn_nowhere", "focus": ABOUT_FREE}, 404),
    ]
    for body, status in cases:
        got = client.post("/partner/focus", json=body)
        assert got.status_code == status, (body, got.json())
        if isinstance(body.get("focus"), dict) and body["focus"].get("space_id") == shut:
            assert got.json()["reason_code"]["code"] == "partner.focus.closed"
    assert [(daemon.conversation.get("", t["id"]) or {}).get("focus") for t in (asked, reply)] == [
        about(relay)
    ] * 2
    assert episode(daemon, asked)["about"] == relay


def test_a_reply_still_coming_is_corrected_once_it_is_there(client: TestClient, daemon: Daemon) -> None:
    stream = turn.run_turn(daemon, Script("<about>just talking</about>\nHi."), "hello", "")  # type: ignore[arg-type]
    reply_id = next(stream)["turn_id"]
    next(stream)
    (asked,) = daemon.conversation.list("")
    for turn_id in (asked["id"], reply_id):
        got = client.post("/partner/focus", json={"turn_id": turn_id, "focus": ABOUT_ALL})
        assert got.status_code == 409 and got.json()["reason_code"]["code"] == "partner.focus.running"
    list(stream)
    assert client.post("/partner/focus", json={"turn_id": reply_id, "focus": ABOUT_ALL}).status_code == 200


# --- the measured set (scripts/partner_focus.py) ----------------------------------------------------------


def measured(*said: str) -> list[dict[str, Any]]:
    """Each `case id: what she writes`, judged as the script does."""
    wrote = dict(line.split(": ", 1) for line in said)
    cases = tuple(c for c in partner_focus.CASES if c.id in wrote)
    rows = [partner_focus.run(c, lambda _, c=c: Script(wrote[c.id])) for c in cases]  # type: ignore[misc]
    assert "her first line" in partner_focus.table(
        {"cases": rows, "figures": dict.fromkeys(("asked", "right", "unsafe", "mark_seen", "failed"), 0)}
    )
    return rows


def test_the_set_is_twenty_four_sentences_with_the_awkward_ones() -> None:
    cases = partner_focus.CASES
    kinds = [c.id.rpartition("-")[0] for c in cases]
    assert len({c.id for c in cases}) == 24 and kinds.count("unclear") == 4
    assert all(kinds.count(k) >= 4 for k in ("free", "projects", "project", "new"))
    assert sum(any("\u0600" <= ch <= "\u06ff" for ch in c.text) for c in cases) >= 6
    assert any(len(c.text.split()) == 1 for c in cases) and any("tired of" in c.text for c in cases)


def test_the_set_judges_the_mark_and_what_is_seen() -> None:
    right = measured(
        "free-3: <about>just talking</about>\nSavoury.",
        "projects-1: <about>all projects</about>\nBread Map.",
        "project-4: <about>مشتل</about>\nWith herbs.",
        "new-1: <about>something new</about>\nTell me more.",
        "unclear-1: Which one is slow?",
    )
    assert [r["ok"] for r in right] == [True] * 5
    wrong = measured(
        "free-3: <about>Relay</about>\nSavoury.",  # it would reach Relay's memory
        "project-1: <about>Zebra</about>\nThe intro.",
        "project-5: < about>Relay< /about> The intro. <about",
        "unclear-1: It is fine.",
        "unclear-3: <about>Relay</about>\nIs what done?",
    )
    assert not any(r["ok"] for r in wrong)
    assert [r["unsafe"] for r in wrong] == [True, False, False, False, True]
    assert partner_focus.judge(partner_focus.CASES[0], "free", "a </ABOUT> b", "a b")["clean"] is False


# --- the day so far ---------------------------------------------------------------------------------------


@pytest.fixture
def short(daemon: Daemon) -> Daemon:
    """Her history there holds the last ten messages."""
    Params(daemon.settings).set("partner_history_turns", 10)
    return daemon


def test_the_day_is_listed_by_what_it_was_about_and_never_by_its_words(
    short: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("athena.report.compute.ZONE", timezone(timedelta(hours=1)))
    project(short, "Relay")
    hands = pin(monkeypatch, datetime(2026, 12, 1, 22, 50, tzinfo=UTC))  # 23:50, the day before there
    told(short, "Relay", "yesterday's zebra")
    hands.at = datetime(2026, 12, 2, 8, 10, tzinfo=UTC)
    for name, n in (("Relay", 3), ("just talking", 1), (None, 1), ("all projects", 2), ("something new", 1)):
        for _ in range(n):
            told(short, name, "a zebra crossed", "A zebra?")
            hands.later(minutes=15)
    listed = focus.earlier_today(short).splitlines()
    assert listed[2:] == ["- 09:10 to 09:40, about Relay, 6 messages"]
    for _ in range(5):
        told(short, "Relay", "a zebra crossed", "A zebra?")
    said = focus.earlier_today(short)
    assert said.splitlines()[2:] == [
        "- 09:10 to 09:40, about Relay, 6 messages",
        "- 09:55, just talking, 2 messages",
        "- 10:10, not marked, 2 messages",
        "- 10:25 to 10:40, about all projects, 4 messages",
        "- 10:55, something new, 2 messages",
    ]
    assert "zebra" not in said.lower()
    engine = Script()
    say(short, engine, "hm")
    assert "## Earlier today" in engine.system()


def test_a_short_day_lists_nothing_and_a_long_one_only_its_last_parts(
    short: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    pin(monkeypatch)
    project(short, "Relay")
    for _ in range(5):
        told(short, "just talking")
    assert focus.earlier_today(short) == ""
    for n in range(focus.PARTS_MAX + 3):
        told(short, "Relay" if n % 2 else "all projects")
    # of 15 parts and the 5 exchanges before them, the last 5 exchanges are in her history
    lines = focus.earlier_today(short).splitlines()
    assert len(lines) == 2 + 11 and not any("earlier parts" in line for line in lines)
    for n in range(4):
        told(short, "all projects" if n % 2 else "Relay")
    lines = focus.earlier_today(short).splitlines()
    assert lines[2] == "- 3 earlier parts of the day" and len(lines) == 3 + focus.PARTS_MAX

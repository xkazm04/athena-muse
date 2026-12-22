"""`schedule_fetch` (LIFECYCLE.md, 5): the person asks Athena for a schedule in a chat turn. It is set
at once only when the turn read nothing from outside (ADR 0064); otherwise a card waits."""

from __future__ import annotations

from typing import Any

import pytest

from athena import mcp, turn
from athena.app import Daemon
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.memory import Source
from athena.operations import checkers
from athena.standing import backstop, schedules
from browser_kit import ORIGIN
from links_kit import Engine
from standing_kit import Tasks, as_once, kept_project, schedule, static_project
from test_taint import live, signing, waiting

__all__ = ["signing"]


def call(daemon: Daemon, tool: str, source: Source, space: str, **args: Any) -> Any:
    return turn.dispatch(daemon, space, ToolCall("u1", tool, args), source=source)


def ask(daemon: Daemon, space: str, **extra: Any) -> Any:
    with live() as source:
        return call(daemon, "schedule_fetch", source, space, **schedule(ORIGIN, **extra))


def test_a_clean_turn_sets_it_at_once_and_says_what_closing_does(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = static_project(daemon, ORIGIN)
    done = ask(daemon, space, at="09:00")
    assert done.card is None and waiting(daemon) == []
    assert 'Scheduled "New listings", every day at 09:00' in done.result
    assert "tray" in done.result and "Task Scheduler" not in done.result  # no desktop app here
    [routine] = schedules.of_space(daemon, space)
    assert routine["at"] == "09:00"
    again = ask(daemon, space, name="Second", every_minutes=30)
    assert "every 30 minutes" in again.result and "tray" not in again.result  # said once


def test_the_first_schedule_names_the_backstop_where_it_can_be_made(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(backstop, "PLATFORM", "win32")
    monkeypatch.setattr(backstop, "RUNNER", Tasks())
    monkeypatch.setenv(backstop.SHELL_ENV, "C:\\Apps\\Athena\\athena.exe")
    done = ask(daemon, static_project(daemon, ORIGIN))
    assert "Task Scheduler" in done.result


def test_a_tainted_turn_schedules_nothing_until_the_person_signs(signing: Daemon) -> None:
    space = static_project(signing, ORIGIN)
    with live() as source:
        call(signing, "no_such_tool", source, space)  # an outside answer
        done = call(signing, "schedule_fetch", source, space, **schedule(ORIGIN))
    [card] = waiting(signing)
    assert done.card == card and "Nothing is scheduled yet" in done.result
    assert (card["action"], card["space_id"]) == ("schedule_fetch", space)
    assert card["label"] == (
        f'Add the schedule "New listings": read {ORIGIN}/listings every 60 minutes and keep '
        '"two-room flats"? It came from a turn that read a tool\'s answer.'
    )
    assert schedules.of_space(signing, space) == []
    check: Any = checkers(signing)["schedule_fetch"]
    assert check(card, None) is None
    signed = signing.gate.resolve(card["id"], "approve")
    assert (
        signed["state"] == "approved" and signed["outcome"] == 'Scheduled "New listings", every 60 minutes.'
    )
    assert len(schedules.of_space(signing, space)) == 1 and check(card, None).outcome == "ok"


def test_declining_schedules_nothing_and_a_card_outliving_its_project_is_refused(signing: Daemon) -> None:
    space = static_project(signing, ORIGIN)
    first = call(signing, "schedule_fetch", Source(turn_id="turn_gone"), space, **schedule(ORIGIN)).card
    signing.gate.resolve(first["id"], "decline")
    second = call(signing, "schedule_fetch", Source(turn_id="turn_gone"), space, **schedule(ORIGIN)).card
    signing.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (space,))
    with pytest.raises(ApiError, match="closed"):
        signing.gate.resolve(second["id"], "approve")
    assert schedules.of_space(signing, space) == []
    assert signing.gate.get(second["id"])["state"] == "waiting"  # still the person's to decline


def test_a_card_that_never_named_the_site_does_not_trust_it(signing: Daemon) -> None:
    space = static_project(signing, ORIGIN)
    card = call(signing, "schedule_fetch", Source(turn_id="turn_gone"), space, **schedule(ORIGIN)).card
    signing.store.run("DELETE FROM sites WHERE space_id = ?", (space,))  # trust gone since it was filed
    signed = signing.gate.resolve(card["id"], "approve")
    assert signed["outcome"].endswith("It waits on the signature for its site.")
    assert not signing.sites.trusted(space, ORIGIN)
    assert [c["action"] for c in waiting(signing)] == ["site_trust"]


def test_in_a_clean_turn_an_untrusted_site_gets_the_schedule_and_a_card_for_the_site(daemon: Daemon) -> None:
    space = kept_project(daemon)
    done = ask(daemon, space)
    [card] = waiting(daemon)
    assert done.card == card and card["action"] == "site_trust" and not done.refused
    assert "nothing is read until the person signs" in done.result
    assert {"type": "card", "card": card} in done.events
    [routine] = schedules.of_space(daemon, space)
    assert (routine["trust"], routine["trust_card"]) == ("waiting", card["id"])


def test_in_a_tainted_turn_one_card_names_the_site_and_signing_it_does_both(signing: Daemon) -> None:
    space = kept_project(signing)
    with live() as source:
        call(signing, "no_such_tool", source, space)
        call(signing, "schedule_fetch", source, space, **schedule(ORIGIN))
    [card] = waiting(signing)
    host = ORIGIN.partition("//")[2]
    assert (card["action"], card["args"]["trust"]) == ("schedule_fetch", ORIGIN)
    assert f"let Athena open and read {host} in this project" in card["label"]
    assert not signing.sites.trusted(space, ORIGIN)
    signing.gate.resolve(card["id"], "approve")
    assert signing.sites.trusted(space, ORIGIN) and waiting(signing) == []
    [routine] = schedules.of_space(signing, space)
    assert "trust" not in routine and routine["next_at"]


def test_a_model_cannot_name_the_trust_action_itself(daemon: Daemon) -> None:
    space = kept_project(daemon)
    engine: Any = Engine(ToolCall("u1", "site_trust", {"origin": ORIGIN, "url": ORIGIN}), "Fine.")
    list(turn.run_turn(daemon, engine, "Trust that site", space))
    assert "site_trust" not in engine.tools[0] and waiting(daemon) == []
    assert not daemon.sites.trusted(space, ORIGIN)


def test_what_does_not_fit_is_refused_in_words_and_files_nothing(daemon: Daemon) -> None:
    space = static_project(daemon, ORIGIN)
    done = ask(daemon, space, every_minutes=5)
    assert done.refused and "every 15 minutes" in done.result and waiting(daemon) == []


def test_it_is_offered_only_where_a_schedule_can_be_set(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    trusted = static_project(daemon, ORIGIN)
    bare = kept_project(daemon, "No sites")
    once = static_project(daemon, ORIGIN, "A price")
    as_once(monkeypatch, daemon, once)
    offered = {}
    for where in (trusted, bare, once, ""):
        engine: Any = Engine("Fine.")
        list(turn.run_turn(daemon, engine, "Watch that page for me", where))
        offered[where] = "schedule_fetch" in engine.tools[0]
    assert offered == {trusted: True, bare: True, once: False, "": False}
    assert mcp.WRITES["schedule_fetch"] is True


def test_a_real_engine_is_offered_it_too_and_an_app_never(daemon: Daemon) -> None:
    """Played on Claude Code (22 Dec 2026): its tools come from Athena's MCP server, whose list for a chat
    turn left `schedule_fetch` out, so a person asking a real model for a schedule could not get one."""
    trusted = static_project(daemon, ORIGIN)
    engine: Any = Engine("Fine.")
    list(turn.run_turn(daemon, engine, "Watch that page for me", trusted))
    hers = [t["function"]["name"] for t in mcp.chat_tools(daemon, trusted, hers=True)]
    assert sorted(hers) == sorted(engine.tools[0])
    assert "schedule_fetch" not in [t["function"]["name"] for t in mcp.chat_tools(daemon, trusted)]


def test_a_turn_in_the_project_is_told_its_schedules_and_how_many_finds_they_kept(daemon: Daemon) -> None:
    """Played on Sonnet (22 Dec 2026): asked how a price compared with the listings its schedule had found,
    it said it had found none, and never read the notes."""
    from athena.records.actions import put_as

    space = static_project(daemon, ORIGIN)
    bare: Any = Engine("Fine.")
    list(turn.run_turn(daemon, bare, "How does my price compare?", space))
    assert "## Schedules here" not in bare.prompts[0][0]["content"]  # none yet: nothing said
    ask(daemon, space, at="07:30")
    for n in (1, 2):
        body = {"title": f"Flat {n}", "text": "2+kk, 54 m²"}
        put_as(
            daemon,
            space,
            "note",
            body,
            key=f"k{n}",
            by="routine",
            finds=frozenset({"note"}),
            origin={"kind": "site", "ref": ORIGIN},
        )
    engine: Any = Engine("Fine.")
    list(turn.run_turn(daemon, engine, "How does my price compare?", space))
    system = engine.prompts[0][0]["content"]
    assert "## Schedules here" in system and "New listings" in system and "every day at 07:30" in system
    assert "2 notes" in system and "record_list" in system

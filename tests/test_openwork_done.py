"""`goal_done` (LIFECYCLE.md, 6): a chat marks a goal of the roadmap done, the way a schedule is set. At once
in a turn that read nothing from outside, a card when it did, never for a goal a run holds; the roadmap's
Reopen undoes it. A real engine, asked what to do next in a project without a folder, said a goal "completes"
when nothing recorded it."""

from __future__ import annotations

from typing import Any

import pytest

from athena import mcp, turn
from athena.app import Daemon
from athena.contracts import CATALOG
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.memory import Source
from athena.openwork import done as goal_done
from athena.openwork import store as roadmaps
from athena.operations import checkers
from athena.runs.store import Run, RunTable
from links_kit import Engine
from test_taint import live, signing, waiting

__all__ = ["signing"]


def _project(daemon: Daemon) -> tuple[str, dict[str, str]]:
    """A project without a folder: two goals planned, one done."""
    space_id = daemon.spaces.create({"name": "Spanish"})["id"]
    p = roadmaps.new_priority("Everyday Spanish")
    goals = [
        roadmaps.new_goal(p["id"], "Take a placement test", "You know your level", "queued"),
        roadmaps.new_goal(p["id"], "Learn 300 errand words", "300 cards reviewed", "proposed"),
        roadmaps.new_goal(p["id"], "Book a tutor", "A first lesson is booked", "done"),
    ]
    roadmaps.agree(daemon, space_id, {"priorities": [p], "goals": goals})
    return space_id, {g["title"]: g["id"] for g in goals}


def _status(daemon: Daemon, space_id: str, goal_id: str) -> str:
    return next(g["status"] for g in roadmaps.roadmap(daemon, space_id)["goals"] if g["id"] == goal_id)


def call(daemon: Daemon, space: str, source: Source, **args: Any) -> Any:
    return turn.dispatch(daemon, space, ToolCall("g1", "goal_done", args), source=source)


def test_a_clean_turn_marks_it_done_at_once_and_reopen_undoes_it(daemon: Daemon) -> None:
    space, ids = _project(daemon)
    assert CATALOG["goal_done"] == "auto" and mcp.WRITES["goal_done"] is True
    with live() as source:
        marked = call(daemon, space, source, goal="take a  placement TEST")
    assert marked.card is None and not marked.refused and waiting(daemon) == []
    assert marked.result == 'Marked "Take a placement test" done. The person can reopen it on the roadmap.'
    assert _status(daemon, space, ids["Take a placement test"]) == "done"
    road = roadmaps.roadmap(daemon, space)
    reopened = [dict(g, status="proposed") if g["status"] == "done" else g for g in road["goals"]]
    roadmaps.change(daemon, space, {"goals": reopened})  # the roadmap's Reopen
    assert _status(daemon, space, ids["Take a placement test"]) == "proposed"


def test_she_is_offered_it_only_where_a_goal_is_open_and_refused_what_does_not_fit(daemon: Daemon) -> None:
    space, _ = _project(daemon)
    flat = daemon.spaces.create({"name": "Flat"})["id"]
    offered = {}
    for where in (space, flat, ""):
        engine: Any = Engine("Fine.")
        list(turn.run_turn(daemon, engine, "I took the test", where))
        offered[where] = "goal_done" in engine.tools[0]
    assert offered == {space: True, flat: False, "": False}
    with live() as source:
        assert call(daemon, space, source, goal="Book a tutor").result == '"Book a tutor" is done already.'
        missing = call(daemon, space, source, goal="Learn 3000 words")
        assert missing.refused and "nothing changed" in missing.result
        assert call(daemon, space, source).refused


def test_a_turn_on_an_engine_that_calls_her_tools_itself_has_it_through_its_lease(daemon: Daemon) -> None:
    """Claude Code calls her tools through the MCP lease of the turn: a real one said it had no way to mark
    the goal done, because the lease listed only what `mcp.chat_tools` lists."""
    space, ids = _project(daemon)
    engine: Any = Engine("Fine.")
    list(turn.run_turn(daemon, engine, "I took the test", space))
    with live() as source:
        lease = daemon.mcp.mint(space, turn_id=source.turn_id, tools=frozenset(engine.tools[0]))
        listed: Any = mcp.handle(daemon, lease, {"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
        assert "goal_done" in {t["name"] for t in listed["result"]["tools"]}
        out = mcp.call_tool(daemon, lease, "goal_done", {"goal": "Take a placement test"})
    assert out["isError"] is False and _status(daemon, space, ids["Take a placement test"]) == "done"
    outside = daemon.mcp.mint(space)  # an outside host's lease, not a turn of hers
    listed = mcp.handle(daemon, outside, {"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert "goal_done" not in {t["name"] for t in listed["result"]["tools"]}


@pytest.mark.parametrize("held", ["running", "review"])
def test_never_for_a_goal_a_run_holds(daemon: Daemon, held: str) -> None:
    space, ids = _project(daemon)
    goal = ids["Learn 300 errand words"]
    RunTable(daemon.store).insert(Run("run_1", space, held, "2026-12-22T20:00:00Z", None, {"goal": goal}))  # type: ignore[arg-type]
    with live() as source:
        refused = call(daemon, space, source, goal="Learn 300 errand words")
    assert refused.refused and "its review decides it" in refused.result
    assert _status(daemon, space, goal) == "proposed"


def test_a_tainted_turn_marks_nothing_until_the_person_signs(signing: Daemon) -> None:
    space, ids = _project(signing)
    with live() as source:
        turn.dispatch(signing, space, ToolCall("x", "no_such_tool", {}), source=source)  # an outside answer
        filed = call(signing, space, source, goal="Take a placement test")
    [card] = waiting(signing)
    assert filed.card == card and "It is not done yet" in filed.result
    assert (
        card["label"] == 'Mark "Take a placement test" done? It came from a turn that read a tool\'s answer.'
    )
    assert _status(signing, space, ids["Take a placement test"]) == "queued"
    check: Any = checkers(signing)["goal_done"]
    assert check(card, None) is None
    signed = signing.gate.resolve(card["id"], "approve")
    assert signed["outcome"] == "Done: Take a placement test."
    assert _status(signing, space, ids["Take a placement test"]) == "done"
    assert check(card, None).outcome == "ok"


def test_a_card_signed_after_a_run_took_the_goal_is_refused(signing: Daemon) -> None:
    space, ids = _project(signing)
    card = call(signing, space, Source(turn_id="turn_gone"), goal="Learn 300 errand words").card
    goal = ids["Learn 300 errand words"]
    RunTable(signing.store).insert(
        Run("run_2", space, "running", "2026-12-22T20:00:00Z", None, {"goal": goal})
    )  # type: ignore[arg-type]
    with pytest.raises(ApiError, match="its review decides it"):
        signing.gate.resolve(card["id"], "approve")
    assert _status(signing, space, goal) == "proposed"


def test_her_frame_says_a_goal_is_done_only_once_it_is_recorded(daemon: Daemon) -> None:
    space, _ = _project(daemon)
    plan = roadmaps.for_turn(daemon, space)
    assert plan is not None and "goal_done" in plan and "only once" in plan


def test_the_module_registers_one_name() -> None:
    assert {"goal_done"} == goal_done.NAMES and goal_done.NAME in turn.OWN

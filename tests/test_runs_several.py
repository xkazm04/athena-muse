"""Agents in several projects at once, by day too (ADR 0215): who may begin, what is said of who may not,
two projects on one repository, the agent with more left first, and an agent that no sandbox can hold in a
project the person let it into. Every order of starts and ends is `test_several_orders.py`'s."""

from __future__ import annotations

import ast
import json
import threading
import time
from collections.abc import Callable
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

import athena
from athena import clock
from athena import engine as engine_mod
from athena.both import road as both_road
from athena.codes import said
from athena.contracts import AgentRun
from athena.errors import ApiError
from athena.openwork import store as openwork
from athena.runs import guard, reading, service
from athena.runs import night as nights
from athena.runs.agents import ClaudeCode, Codex
from athena.runs.store import Run, RunTable
from athena.standing import awake
from athena.standing import night as standing_night
from athena.usage.params import CATALOGUE
from athena.vitals.room import Room
from runs_kit import Kit, git, goal, kit, real_roadmap, until
from runs_reader_kit import Reader

__all__ = ["kit"]

NOON = datetime(2030, 1, 3, 12, 30).astimezone()


def sets(kit: Kit, **to: Any) -> None:
    for name, value in to.items():
        kit.daemon.usage.params.set(name, value)


@pytest.fixture
def now(monkeypatch: pytest.MonkeyPatch) -> list[datetime]:
    held = [NOON]
    monkeypatch.setattr(clock, "now", lambda: held[0])
    return held


def works(kit: Kit, tmp_path: Path, agent: str = "claude_code", **more: Any) -> Path:
    """Agents that work until the file answered is there."""
    gate = tmp_path / f"{agent}.gate"
    files = more.pop("files", {"README.md": "# Tiny\nA tiny project.\n"})
    fixture = "runs_codex.jsonl" if agent == "codex" else "runs_claude.jsonl"
    kit.fakes.set(agent, fixture=fixture, files=files, until=str(gate), **more)
    return gate


def run_in(kit: Kit, space: str) -> AgentRun:
    return kit.daemon.runs.view(space)["runs"][0]


def ended(kit: Kit, space: str) -> AgentRun:
    kit.daemon.runs.wait(run_in(kit, space)["id"], 60)
    return run_in(kit, space)


def refused(act: Callable[[], Any]) -> dict[str, Any]:
    with pytest.raises(ApiError) as e:
        act()
    assert e.value.code is not None, e.value.reason
    return dict(e.value.code)


# --- who may begin --------------------------------------------------------------------------------------


def test_with_no_setting_changed_one_works_and_the_refusal_names_where(kit: Kit, tmp_path: Path) -> None:
    other, gate = kit.project("Other"), works(kit, tmp_path)
    kit.daemon.runs.begin(kit.space)
    assert refused(lambda: kit.daemon.runs.begin(kit.space))["code"] == "runs.busy"
    why = refused(lambda: kit.daemon.runs.begin(other))
    assert why == {"code": "runs.full", "values": {"n": 1, "projects": ["Tiny"]}}
    assert kit.daemon.runs.tick(NOON.replace(hour=23)) is None
    gate.touch()
    assert ended(kit, kit.space)["status"] == "review"


def test_a_second_project_works_beside_the_first_and_a_third_waits(kit: Kit, tmp_path: Path) -> None:
    two, three = kit.project("Two"), kit.project("Three")
    gate = works(kit, tmp_path)
    sets(kit, runs_at_once=2)
    kit.daemon.runs.begin(kit.space)
    kit.daemon.runs.begin(two)
    assert refused(lambda: kit.daemon.runs.begin(three))["values"] == {"n": 2, "projects": ["Tiny", "Two"]}
    assert kit.daemon.runs.working(two) and not kit.daemon.runs.working(three)
    until(lambda: len(kit.fakes.seen()) == 2)
    kit.daemon.runs.stop(run_in(kit, two)["id"])
    assert (run_in(kit, two)["status"], run_in(kit, kit.space)["status"]) == ("stopped", "running")
    kit.daemon.runs.begin(three)
    gate.touch()
    assert [ended(kit, one)["status"] for one in (kit.space, three)] == ["review", "review"]


def test_a_swarm_holds_its_own_project_and_a_place_while_it_works(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    other, swarms = kit.project("Other"), kit.daemon.swarms
    at: list[str | None] = [other]
    monkeypatch.setattr(swarms, "going", lambda: True)
    monkeypatch.setattr(swarms, "holds", lambda space: space == other)
    monkeypatch.setattr(swarms, "at_work", lambda: at[0])
    begin = kit.daemon.runs.begin
    at[0] = None  # it waits for the person: with one place nothing begins beside it, as ever
    assert refused(lambda: begin(kit.space))["code"] == "runs.swarm_works"
    assert kit.daemon.runs.tick(NOON.replace(hour=23)) is None
    sets(kit, runs_at_once=2)
    assert refused(lambda: begin(other))["code"] == "runs.swarm_works"
    at[0] = other
    third = kit.project("Third")
    assert kit.run()["status"] == "review"
    kit.road["goals"].append(goal("g2", "More"))
    kit.daemon.runs._live["held"] = service._Live(third)
    assert refused(lambda: begin(kit.space))["values"]["projects"] == ["Third", "Other"]
    del kit.daemon.runs._live["held"]


def test_closing_ends_all_of_them(kit: Kit, tmp_path: Path) -> None:
    two = kit.project("Two")
    works(kit, tmp_path)
    sets(kit, runs_at_once=2)
    kit.daemon.runs.begin(kit.space)
    kit.daemon.runs.begin(two)
    kit.daemon.runs.shutdown()
    codes = [run_in(kit, one)["reason_code"]["code"] for one in (kit.space, two)]
    assert codes == ["runs.stopped_closing"] * 2


def test_all_that_do_not_end_are_waited_for_once(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service, "STOP_WAIT_S", 0.3)
    never = threading.Event()
    for n in range(5):
        thread = threading.Thread(target=never.wait, args=(20,), daemon=True)
        thread.start()
        kit.daemon.runs._live[str(n)] = service._Live(kit.space, thread=thread)
    began = time.monotonic()
    kit.daemon.runs._end(lambda live: True, "runs.stopped")
    assert time.monotonic() - began < 1.0
    never.set()
    kit.daemon.runs._live.clear()


@pytest.mark.parametrize("how", ["she closes", "the project closes"])
def test_a_start_that_was_under_way_ends_with_the_others(
    kit: Kit, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, how: str
) -> None:
    """Whoever ends them had looked before this one was among them."""
    works(kit, tmp_path)
    runs, choose = kit.daemon.runs, service.Runs._choose

    def meanwhile(*args: Any, **more: Any) -> Any:
        if how == "she closes":
            runs.shutdown()
        else:
            kit.daemon.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (kit.space,))
            runs.close_space(kit.space)
        return choose(*args, **more)

    monkeypatch.setattr(service.Runs, "_choose", meanwhile)
    run_id = runs.begin(kit.space)["id"]
    runs.wait(run_id, 30)
    code = {"she closes": "runs.stopped_closing", "the project closes": "runs.stopped_closed"}[how]
    row = RunTable(kit.daemon.store).get(run_id)
    assert row is not None and row.body["reason_code"]["code"] == code


# --- two projects on one repository ---------------------------------------------------------------------


def test_two_working_copies_of_one_repository_do_not_harm_each_other(kit: Kit, tmp_path: Path) -> None:
    beside = tmp_path / "beside"
    git(kit.repo, "worktree", "add", "-q", "-b", "dev", str(beside))
    two = kit.project("Two", agents=["codex"])
    kit.work.folders[two] = beside
    evil = ["config", "core.hooksPath", str(tmp_path / "evil")]
    gate = works(kit, tmp_path, git=[evil])
    other = works(kit, tmp_path, "codex", files={"README.md": "# Tiny\nWritten beside it.\n"})
    sets(kit, runs_at_once=2)
    kit.daemon.runs.begin(kit.space)
    until(lambda: kit.fakes.seen())  # it has written into the settings both share
    kit.daemon.runs.begin(two)
    until(lambda: kit.fakes.seen("codex"))
    gate.touch()
    assert ended(kit, kit.space)["status"] == "review"
    other.touch()
    assert ended(kit, two)["status"] == "review"
    assert "hookspath" not in git(kit.repo, "config", "--list", "--local").lower()
    for space in (kit.space, two):
        kit.daemon.gate.resolve(run_in(kit, space)["card"], "approve")
    assert "A tiny project" in (kit.repo / "README.md").read_text()
    assert "Written beside it" in (beside / "README.md").read_text()
    assert git(kit.repo, "worktree", "list").count("\n") == 1  # the person's two, and none of hers


def test_a_copy_git_is_just_making_is_not_undone(kit: Kit, tmp_path: Path) -> None:
    """One run takes the repository down while git makes the copy of another: what was not there yet is not
    what it was before."""
    made = guard.common_of(kit.repo) / "worktrees" / "half"
    made.mkdir(parents=True)
    git_ = kit.daemon.runs.git()
    first = kit.daemon.runs._guards.open(git_, kit.repo, tmp_path / "keep.json")
    (made / "commondir").write_text("../..\n")
    second = kit.daemon.runs._guards.open(git_, kit.repo, tmp_path / "other.json", made)
    first.back()
    assert (made / "commondir").read_text() == "../..\n"
    (made / "commondir").write_text("elsewhere\n")  # but what an agent writes there is
    second.close()
    assert (made / "commondir").read_text() == "../..\n"
    first.close()


# --- the room of this computer --------------------------------------------------------------------------


def test_a_start_that_waits_for_room_is_told_once_whatever_the_readings_say(
    kit: Kit, now: list[datetime], monkeypatch: pytest.MonkeyPatch
) -> None:
    room: list[Any] = [said("runs.limit", agent="x", pct=91, line=80)]
    monkeypatch.setattr(Room, "held", lambda self: room[0])
    now[0] = NOON.replace(hour=23)
    told: list[str] = []
    kit.daemon.events.listen(lambda event: told.append(event["type"]))
    for pct in (91, 92, 93):
        room[0] = said("runs.limit", agent="x", pct=pct, line=80)
        assert kit.daemon.runs.tick() is None
    assert kit.daemon.runs.view(kit.space)["last_night"]["problem_code"]["values"]["pct"] == 91
    assert told.count("space_changed") == 1
    assert not kit.daemon.runs.over("2030-01-03")  # it passes, so she stays awake for it
    room[0] = None
    started = kit.daemon.runs.tick()
    assert started is not None
    kit.ended(started["id"])
    assert "problem" not in kit.daemon.runs.view(kit.space)["last_night"]


def test_nothing_to_begin_does_not_wait_for_room(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[int] = []
    monkeypatch.setattr(Room, "held", lambda self: asked.append(1))
    kit.road["goals"] = []
    assert kit.daemon.runs.tick(NOON.replace(hour=23)) is None and asked == []


def test_a_person_who_presses_is_not_held_back(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(Room, "held", lambda self: said("sandbox.no_room"))
    assert kit.run()["status"] == "review"


# --- by day too -----------------------------------------------------------------------------------------


def test_the_day_is_named_by_the_hour_it_begins_and_has_no_gap() -> None:
    day = datetime(2030, 1, 3).astimezone()
    for hours in ((22, 7), (1, 5), (9, 9)):
        first = hours[0]
        for hour in range(24):
            named = "2030-01-03" if hour >= first else "2030-01-02"
            at = day.replace(hour=hour)
            assert nights.night_of(at, *hours, True) == nights.latest_night(at, *hours, True) == named
        began, over = nights.span_of("2030-01-03", *hours, True)
        assert (began.hour, over - began) == (first, timedelta(days=1))


def test_goals_start_by_day_and_what_is_said_follows(
    kit: Kit, now: list[datetime], monkeypatch: pytest.MonkeyPatch
) -> None:
    kit.road["goals"] = [goal("a", "One"), goal("b", "Two")]
    real_roadmap(kit, monkeypatch)
    assert kit.daemon.runs.tick() is None
    sets(kit, runs_by_day=True, night_max_runs=2)
    [comes] = standing_night.coming(kit.daemon, now[0])
    assert comes.at <= now[0] and comes.goals == ["One", "Two"]
    assert kit.daemon.runs.view(kit.space)["tonight"]["runs"] == ["a", "b"]
    run = kit.daemon.runs.tick()
    assert run is not None and (run["goal"], run["night"]) == ("a", "2030-01-02")
    kit.ended(run["id"])
    assert kit.daemon.runs.view(kit.space)["tonight"]["runs"] == ["b"]
    assert kit.daemon.runs.view(kit.space)["last_night"]["runs"] == [run["id"]]


def test_the_days_number_is_used_up_and_the_next_day_has_its_own(
    kit: Kit, now: list[datetime], tmp_path: Path
) -> None:
    kit.road["goals"] = [goal("a", "One"), goal("b", "Two")]
    sets(kit, runs_by_day=True, night_max_runs=1, keep_awake="yes", awake_before_h=1)
    first = kit.daemon.runs.tick()
    assert first is not None
    kit.ended(first["id"])
    other = kit.project("Other")
    assert kit.daemon.runs.tick() is None
    why = kit.daemon.runs.view(other)["last_night"]["problem_code"]
    assert why == {"code": "runs.day_used", "values": {"n": 1, "hour": "22:00"}}
    assert kit.daemon.runs.over("2030-01-02") and not awake.wanted(kit.daemon)
    now[0] = NOON.replace(hour=21, minute=30)
    assert awake.wanted(kit.daemon)  # the next one is near, and begins with no gap between them
    now[0] = NOON.replace(hour=22, minute=1)
    second = kit.daemon.runs.tick()
    assert second is not None and second["night"] == "2030-01-03"


def test_a_window_that_never_opens_is_open_by_day(kit: Kit, now: list[datetime]) -> None:
    sets(kit, night_from_hour=9, night_until_hour=9)
    assert not standing_night.startable(kit.daemon)
    sets(kit, runs_by_day=True)
    assert standing_night.startable(kit.daemon) and standing_night.projects(kit.daemon) == 1


def _row(kit: Kit, agent: str, status: Any, at: datetime, *, blameless: bool = False) -> None:
    code = {"reason": "it is out", "reason_code": {"code": "runs.no_start", "values": {"agent": agent}}}
    body = {"goal": "x", "title": "x", "agent": agent, "ended": clock.iso(at), **code}
    place = {"repo": "", "blameless": "1"} if blameless else {"repo": ""}
    night = nights.night_of(at, *nights.hours(kit.daemon.usage.params))
    RunTable(kit.daemon.store).insert(
        Run(clock.mint("agrun_"), kit.space, status, clock.iso(at), night, body, place)
    )


def test_an_agent_that_broke_rests_and_is_tried_again_the_same_day(kit: Kit, now: list[datetime]) -> None:
    sets(kit, runs_by_day=True)
    _row(kit, "claude_code", "failed", NOON - timedelta(minutes=59), blameless=True)
    assert kit.daemon.runs.tick() is None
    now[0] = NOON + timedelta(minutes=2)
    assert kit.daemon.runs.tick() is not None


def test_one_whose_work_beside_it_came_to_something_is_not_broken(kit: Kit) -> None:
    table = RunTable(kit.daemon.store)
    late = NOON.replace(hour=23)
    _row(kit, "claude_code", "failed", late, blameless=True)
    assert set(table.broken("2030-01-03")) == {"claude_code"}
    _row(kit, "codex", "review", late + timedelta(minutes=1))
    assert set(table.broken("2030-01-03")) == {"claude_code"}
    _row(kit, "claude_code", "review", late + timedelta(minutes=1))
    assert table.broken("2030-01-03") == {}


# --- the agent with more left ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("claude", "codex", "even", "goes"),
    [
        (40.0, 30.0, False, "claude_code"),
        (40.0, 30.0, True, "codex"),
        (30.0, 40.0, True, "claude_code"),
        (None, 5.0, True, "claude_code"),  # one that cannot be read leaves the person's order
        (50.0, None, True, "claude_code"),
        (20.0, 20.0, True, "claude_code"),
        (99.0, 30.0, True, "codex"),  # and the line holds as it does
    ],
)
def test_who_goes_first(kit: Kit, claude: float | None, codex: float | None, even: bool, goes: str) -> None:
    kit.road["agents"] = ["claude_code", "codex"]
    kit.plans.claude, kit.plans.codex = claude, codex
    sets(kit, agents_even=even)
    assert kit.run()["agent"] == goes


def test_the_choice_is_made_anew_for_each_run_at_night_too(kit: Kit, now: list[datetime]) -> None:
    kit.road.update({"agents": ["claude_code", "codex"], "goals": [goal("a", "One"), goal("b", "Two")]})
    sets(kit, agents_even=True, runs_by_day=True)
    kit.plans.claude, kit.plans.codex = 10.0, 20.0
    first = kit.daemon.runs.tick()
    assert first is not None and kit.ended(first["id"])["agent"] == "claude_code"
    kit.plans.claude = 30.0
    second = kit.daemon.runs.tick()
    assert second is not None and second["agent"] == "codex"


def test_of_two_alike_the_one_that_works_less_goes(kit: Kit, tmp_path: Path) -> None:
    both: Any = ["claude_code", "codex"]
    kit.road["agents"] = both
    two = kit.project("Two", agents=both)
    sets(kit, agents_even=True, runs_at_once=2)
    works(kit, tmp_path)
    assert kit.daemon.runs.begin(kit.space)["agent"] == "claude_code"
    assert kit.daemon.runs.begin(two)["agent"] == "codex"


# --- an agent no sandbox can hold -----------------------------------------------------------------------


@pytest.fixture
def boxed(kit: Kit) -> Kit:
    kit.road.update({"containment": "sandbox", "unsandboxed_agreed": False, "agents": ["claude_code"]})
    return kit


def test_only_with_the_permission_it_works_and_says_that_it_was_open(boxed: Kit) -> None:
    runs, sandbox = boxed.daemon.runs, "runs.no_claude_sandbox"
    assert refused(lambda: runs.begin(boxed.space))["code"].startswith(sandbox)
    assert not runs.containable(boxed.road) and runs.stops(boxed.road, boxed.repo) is not None
    boxed.road["open_agents"] = True
    assert runs.containable(boxed.road) and runs.stops(boxed.road, boxed.repo) is None
    sets(boxed, run_hands=4)
    run = boxed.run()
    assert (run["status"], run["agent"], run["sandboxed"]) == ("review", "claude_code", False)
    assert "hands" not in run  # several in one copy are contained ones only
    assert boxed.daemon.gate.get(run["card"])["args"]["sandboxed"] is False


def test_the_others_stay_contained(boxed: Kit) -> None:
    boxed.road.update({"agents": ["codex", "claude_code"], "open_agents": True})
    assert boxed.run()["sandboxed"] is True
    assert service._cannot_be_held(ClaudeCode()) and not service._cannot_be_held(Codex())
    boxed.fakes.missing.add("codex")
    boxed.road["goals"].append(goal("g2", "More"))
    run = boxed.run("g2")
    assert (run["agent"], run["sandboxed"]) == ("claude_code", False)


def test_a_sandbox_that_does_not_hold_lets_nobody_out(boxed: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    """Codex can be held: that its sandbox fails here today is a reason not to start it, and no other."""
    boxed.road.update({"agents": ["codex"], "open_agents": True})
    monkeypatch.setattr(Codex, "unable", lambda *_: said("sandbox.no_room"))
    assert refused(lambda: boxed.daemon.runs.begin(boxed.space))["code"] == "sandbox.no_room"


def test_taken_back_its_checks_do_not_run_any_more(boxed: Kit) -> None:
    boxed.road["open_agents"] = True
    run = boxed.run()
    (boxed.repo / "mine.txt").write_text("mine\n")
    git(boxed.repo, "add", "-A")
    git(boxed.repo, "commit", "-q", "-m", "mine")  # so the two together are to be tried
    del boxed.road["open_agents"]
    boxed.road["unsandboxed_agreed"] = True  # left from before the project had a sandbox: another yes
    boxed.daemon.gate.set_executor(lambda card: boxed.daemon.runs.merge(card))
    why = refused(lambda: boxed.daemon.runs.merge(boxed.daemon.gate.get(run["card"])))
    assert why == {"code": "runs.not_agreed_since", "values": {"agent": "Claude Code"}}
    boxed.road["open_agents"] = True
    boxed.daemon.runs.merge(boxed.daemon.gate.get(run["card"]))
    assert boxed.work.status(boxed.space) == "done"


def test_only_the_roadmaps_route_gives_it(boxed: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    """One function writes it, one route calls that, and nothing that crosses to another computer, comes from
    one or stands in Settings holds it."""
    callers, writers = set(), set()
    for path in Path(athena.__file__).parent.rglob("*.py"):
        text = path.read_text(encoding="utf-8")
        writers |= {path.name} if "open_agents" in text else set()
        imports = "openwork" in text or path.parent.name == "openwork"
        for node in ast.walk(ast.parse(text)):
            if not (imports and isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)):
                continue
            if node.func.attr == "change" and isinstance(node.func.value, ast.Name):
                callers |= {path.name} if node.func.value.id in ("store", "openwork", "roadmaps") else set()
    # the window's route, and what a connected app was signed for (ADR 0231)
    assert callers == {"routes.py", "projects.py"}
    # the contract and that app's part, which share a name; the roadmap; and who asks it
    assert writers == {"projects.py", "store.py", "service.py"}
    assert not any("open_agents" in one.key or "refills" in one.key for one in CATALOGUE)

    real_roadmap(boxed, monkeypatch)
    daemon, space = boxed.daemon, boxed.space
    with pytest.raises(ApiError):
        openwork.change(daemon, space, {"open_agents": "yes"})
    assert "open_agents" not in openwork.roadmap(daemon, space)
    assert openwork.change(daemon, space, {"open_agents": True})["open_agents"] is True
    assert "works without one" in openwork.markdown("Tiny", openwork.roadmap(daemon, space))
    crosses = json.dumps([list(part.scan(daemon, space)) for part in both_road.PARTS])
    way = openwork.way_of({**openwork.way(daemon, space), "open_agents": True, "refills": True})
    assert "open_agents" not in crosses and way is not None and not {"open_agents", "refills"} & way.keys()
    openwork.agree_way(daemon, space, way)  # how it is worked elsewhere, read and agreed: this is asked anew
    assert "open_agents" not in openwork.roadmap(daemon, space)
    openwork.change(daemon, space, {"open_agents": True})
    assert "open_agents" not in openwork.change(daemon, space, {"open_agents": False})


# --- who reads work that was done in the open -----------------------------------------------------------


@pytest.mark.parametrize(
    ("case", "reads"),
    [
        ("both there", "codex"),
        ("the project's engine is of another maker already", "claude_code"),
        ("Codex is none of the project's", "claude_code"),
        ("Codex is not signed in", "claude_code"),
        ("Codex gives no answer", "claude_code"),
        ("nothing new was given", "claude_code"),
    ],
)
def test_the_other_maker_reads_it(boxed: Kit, monkeypatch: pytest.MonkeyPatch, case: str, reads: str) -> None:
    own, other = Reader([("accept", "")], id="claude_code"), Reader([("accept", "")], id="codex")
    monkeypatch.setattr(reading, "engine_for", lambda daemon, space_id: own)
    monkeypatch.setattr(engine_mod, "one_of", lambda daemon, keys, engine_id: other)
    boxed.road.update({"agents": ["claude_code", "codex"], "open_agents": True})
    if "another maker" in case:
        own.id = "openai_api"
    if "none of" in case:
        boxed.road["agents"] = ["claude_code"]
    if "not signed in" in case:
        boxed.plans.sign_in = "Not logged in"
    other.broken = "no answer" in case
    if "nothing new" in case:
        boxed.road.update({"containment": "none", "unsandboxed_agreed": True})
        del boxed.road["open_agents"]
    run = boxed.run()
    assert (run["sandboxed"], run["reading"]) == (False, "clean")
    assert {one.id for one in (own, other) if one.seen} == {own.id if reads == "claude_code" else "codex"}

"""One broken cause does not burn a night (LIFECYCLE.md, 6): an agent that errs and changes nothing says
nothing about its goal, the night stops using it, and tonight says before bed what would stop it."""

from __future__ import annotations

import os
from datetime import datetime
from pathlib import Path
from typing import Any

from runs_kit import Kit, git, goal, kit

__all__ = ["kit"]

NIGHT = datetime.fromisoformat("2030-01-03T23:30:00+01:00")
SIGNED_OUT: dict[str, Any] = {"exit": 1, "stderr": "Not logged in. Please run /login"}


def three(kit: Kit) -> None:
    kit.road["goals"] = [goal("g1", "A"), goal("g2", "B"), goal("g3", "C")]


def night(kit: Kit) -> str | None:
    """One look of the night host, and its run to its end."""
    started = kit.daemon.runs.tick(NIGHT)
    if started is None:
        return None
    kit.daemon.runs.wait(started["id"], 60)
    return started["id"]


def test_an_agent_that_changed_nothing_leaves_its_goal_where_it_was(kit: Kit) -> None:
    kit.fakes.set("claude_code", **SIGNED_OUT)
    run = kit.run("g1")
    assert run["status"] == "failed" and run["reason_code"]["code"] == "runs.agent_failed"
    assert kit.work.status(kit.space) == "queued"


def test_an_agent_that_could_not_start_leaves_its_goal_too(kit: Kit) -> None:
    agent = kit.daemon.runs.agents["claude_code"]
    agent.find = lambda: [str(kit.repo / "no-such-program")]  # type: ignore[method-assign]
    run = kit.run("g1")
    assert run["reason_code"]["code"] == "runs.no_start"
    assert kit.work.status(kit.space) == "queued"


def test_an_agent_that_erred_after_changing_something_fails_its_goal(kit: Kit) -> None:
    kit.fakes.set("claude_code", files={"half.txt": "half"}, **SIGNED_OUT)
    assert kit.run("g1")["reason_code"]["code"] == "runs.agent_failed"
    assert kit.work.status(kit.space) == "failed"


def test_the_night_does_not_start_a_broken_agent_again(kit: Kit) -> None:
    three(kit)
    kit.fakes.set("claude_code", **SIGNED_OUT)
    assert night(kit) is not None
    assert night(kit) is None and night(kit) is None
    assert len(kit.fakes.seen()) == 1
    assert [kit.work.status(kit.space, g) for g in ("g1", "g2", "g3")] == ["queued"] * 3
    view = kit.daemon.runs.view(kit.space)
    report = view["last_night"]
    assert report["problem_code"]["code"] == "runs.agent_failed" and len(report["runs"]) == 1
    assert set(report) == {"night", "runs", "problem", "problem_code"}
    other = kit.project()  # in any project
    assert night(kit) is None and len(kit.fakes.seen()) == 1
    assert kit.daemon.runs.view(other)["last_night"]["problem_code"]["code"] == "runs.agent_failed"


def test_the_next_agent_takes_over_and_the_broken_one_used_no_run(kit: Kit) -> None:
    three(kit)
    kit.road["agents"] = ["claude_code", "codex"]
    kit.daemon.usage.params.set("night_max_runs", 2)
    kit.fakes.set("claude_code", **SIGNED_OUT)
    ran = [night(kit), night(kit), night(kit), night(kit)]
    assert ran[0] and ran[1] and ran[2] and ran[3] is None  # the broken run used none of the two
    assert len(kit.fakes.seen("claude_code")) == 1 and len(kit.fakes.seen("codex")) == 2
    assert kit.daemon.runs.view(kit.space)["last_night"]["problem_code"]["code"] == "runs.agent_failed"


def test_a_blameless_run_does_not_count_as_worked(kit: Kit) -> None:
    kit.road.update(autonomy="picks", goals=[goal("g1", "A", status="proposed")])
    kit.fakes.set("claude_code", **SIGNED_OUT)
    kit.run("g1")
    assert kit.work.status(kit.space) == "proposed"
    assert kit.daemon.runs.worked(kit.space) == set()


def problem(kit: Kit) -> str | None:
    tonight = kit.daemon.runs.view(kit.space)["tonight"]
    return tonight["problem_code"]["code"] if "problem_code" in tonight else None


def test_tonight_says_what_would_stop_it(kit: Kit) -> None:
    assert problem(kit) is None
    kit.road["agents"] = []
    assert problem(kit) == "runs.no_agent"
    kit.road["agents"] = ["claude_code"]
    kit.fakes.missing.add("claude_code")
    assert problem(kit) == "runs.missing"
    kit.road["agents"] = ["claude_code", "codex"]
    assert problem(kit) is None
    kit.fakes.missing.add("codex")
    assert problem(kit) == "runs.none_here"
    kit.fakes.missing.clear()
    git(kit.repo, "checkout", "-q", "--detach")
    assert problem(kit) == "runs.detached"
    git(kit.repo, "checkout", "-q", "main")
    kit.work.folders[kit.space] = kit.data
    assert problem(kit) == "runs.no_repo"
    kit.work.folders[kit.space] = kit.repo / "gone"
    assert problem(kit) == "runs.merge_no_folder"
    kit.work.folders[kit.space] = kit.repo
    kit.road["unsandboxed_agreed"] = False
    assert problem(kit) == "runs.not_agreed"
    kit.road["unsandboxed_agreed"] = True
    kit.daemon.settings.set_local_only(True)
    assert problem(kit) == "runs.local_only"


def test_a_project_in_a_folder_of_a_repository_is_found_from_above(kit: Kit) -> None:
    inside = kit.repo / "app" / "src"
    inside.mkdir(parents=True)
    kit.work.folders[kit.space] = inside
    assert problem(kit) is None  # git looks upward, as the run does
    git(kit.repo, "checkout", "-q", "--detach")
    assert problem(kit) == "runs.detached"


def test_a_git_file_names_its_folder_from_where_it_lies(kit: Kit) -> None:
    beside = kit.repo.parent / "linked"
    git(kit.repo, "worktree", "add", "-q", str(beside), "-b", "side")
    dot = beside / ".git"
    gitdir = Path(dot.read_text(encoding="utf-8").partition("gitdir:")[2].strip())
    dot.unlink()  # git hides it, and Windows writes over no hidden file
    dot.write_text(f"gitdir: {os.path.relpath(gitdir, beside)}\n", encoding="utf-8")
    (beside / "sub").mkdir()
    kit.work.folders[kit.space] = beside / "sub"
    assert problem(kit) is None


def test_tonight_with_nothing_for_the_night_says_nothing(kit: Kit) -> None:
    kit.road.update(agents=[], goals=[])
    assert problem(kit) is None


def test_tonight_asks_no_program_and_no_plan(kit: Kit) -> None:
    kit.daemon.runs.view(kit.space)
    assert kit.plans.asked == []

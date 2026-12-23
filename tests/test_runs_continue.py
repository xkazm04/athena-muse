"""A goal goes on from the work already paid for (LIFECYCLE.md, 6): Stop and closing the app keep it on the
run's branch, a new run starts from it with the person's branch brought in, and the brief says how the
earlier one ended in Athena's own words."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from athena.contracts import AgentRun, Goal
from athena.errors import ApiError
from athena.openwork import store as openwork
from athena.runs.service import Runs
from runs_kit import CHECK, Kit, git, goal, kit, real_roadmap, until

__all__ = ["kit"]

#: Work that fails the check: the README says too little.
HALF = {"half.txt": "half\n"}
REST = {"README.md": "# Tiny\nA tiny project.\n"}


def agent(kit: Kit, **spec: Any) -> None:
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", **spec)


def the_goal(kit: Kit) -> Goal:
    return kit.road["goals"][0]


def go_on(kit: Kit, run: AgentRun) -> AgentRun:
    the_goal(kit).update(status="queued", continues=run["id"])
    return kit.run("g1")


def listed(kit: Kit, run_id: str) -> AgentRun:
    return next(r for r in kit.daemon.runs.view(kit.space)["runs"] if r["id"] == run_id)


def files(kit: Kit, branch: str) -> list[str]:
    return git(kit.repo, "ls-tree", "--name-only", branch).splitlines()


def failed(kit: Kit) -> AgentRun:
    agent(kit, files=HALF)
    run = kit.run("g1")
    assert run["status"] == "failed" and run["reason_code"]["code"] == "runs.check_failed_before"
    return run


def test_a_run_goes_on_from_the_earlier_work_with_the_branch_brought_in(kit: Kit) -> None:
    first = failed(kit)
    assert listed(kit, first["id"])["kept"] is True
    (kit.repo / "mine.txt").write_text("mine\n", encoding="utf-8")
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", "mine")
    agent(kit, files=REST)
    run = go_on(kit, first)
    assert run["status"] == "review", run.get("reason")
    assert run["continues"] == first["id"]
    assert {"half.txt", "mine.txt"} <= set(files(kit, run["branch"]))
    assert run["changed"]["files"] == 2  # the whole change: half.txt and the README
    assert "kept" not in listed(kit, first["id"])  # a newer run holds the work now
    brief = kit.fakes.seen()[-1]["brief"]
    assert "An earlier run left work" in brief and f"did not pass: {CHECK}" in brief
    assert "README says too little" not in brief  # never a check's output
    assert "I added" not in brief  # nor the agent's words


def test_going_on_and_changing_nothing_is_said(kit: Kit) -> None:
    first = failed(kit)
    agent(kit, files={})
    run = go_on(kit, first)
    assert run["reason_code"]["code"] == "runs.nothing_changed"
    # nothing of its own: the earlier run still holds the work
    assert listed(kit, first["id"])["kept"] is True
    assert run["branch"] not in git(kit.repo, "branch", "--format=%(refname:short)").splitlines()


def test_a_conflict_with_the_branch_starts_no_agent(kit: Kit) -> None:
    first = failed(kit)
    (kit.repo / "half.txt").write_text("another\n", encoding="utf-8")
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", "mine")
    run = go_on(kit, first)
    assert run["status"] == "failed" and run["reason_code"]["code"] == "runs.continue_conflict"
    assert len(kit.fakes.seen()) == 1 and kit.work.status(kit.space) == "failed"
    assert run["branch"] not in git(kit.repo, "branch", "--format=%(refname:short)").splitlines()
    assert "continues" not in the_goal(kit)  # it can be started over


def test_a_commit_that_is_gone_starts_no_agent(kit: Kit) -> None:
    first = failed(kit)
    git(kit.repo, "branch", "-D", first["branch"])
    git(kit.repo, "reflog", "expire", "--expire=now", "--all")
    git(kit.repo, "gc", "-q", "--prune=now")
    run = go_on(kit, first)
    assert run["reason_code"]["code"] == "runs.continue_gone" and len(kit.fakes.seen()) == 1
    assert "kept" not in listed(kit, first["id"])


def stopped(kit: Kit, tmp_path: Path, how: str) -> AgentRun:
    pids = tmp_path / f"pids-{how}"
    kit.fakes.set("claude_code", files=HALF, hang=str(pids))
    started = kit.daemon.runs.begin(kit.space, "g1")
    until(pids.exists)
    if how == "stop":
        kit.daemon.runs.stop(started["id"])
    else:
        kit.daemon.runs.shutdown()
        kit.reopen()
    return listed(kit, started["id"])


@pytest.mark.parametrize(("how", "goal_is"), [("stop", "proposed"), ("close", "queued")])
def test_stop_and_closing_the_app_keep_the_work_without_a_card(
    kit: Kit, tmp_path: Path, how: str, goal_is: str
) -> None:
    run = stopped(kit, tmp_path, how)
    assert run["status"] == "stopped" and run["kept"] is True and "card" not in run
    assert "half.txt" in files(kit, run["branch"]) and run["changed"]["files"] == 1
    assert kit.work.status(kit.space) == goal_is
    agent(kit, files=REST)
    again = go_on(kit, run)
    assert again["status"] == "review"
    assert "stopped before it finished" in kit.fakes.seen()[-1]["brief"]


def test_the_next_start_keeps_a_killed_runs_work(
    kit: Kit, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pids = tmp_path / "pids"
    kit.fakes.set("claude_code", files=HALF, hang=str(pids))
    started = kit.daemon.runs.begin(kit.space, "g1")
    until(pids.exists)
    with monkeypatch.context() as dying:
        for name in ("_back", "_release", "_finish", "_salvage"):
            dying.setattr(Runs, name, lambda *args: None)
        kit.daemon.runs.stop(started["id"])
    kit.reopen()
    run = listed(kit, started["id"])
    assert run["status"] == "stopped" and run["kept"] is True
    assert "half.txt" in files(kit, run["branch"])


def test_a_project_closed_keeps_no_work(kit: Kit, tmp_path: Path) -> None:
    pids = tmp_path / "pids"
    kit.fakes.set("claude_code", files=HALF, hang=str(pids))
    started = kit.daemon.runs.begin(kit.space, "g1")
    until(pids.exists)
    kit.daemon.runs.close_space(kit.space)
    run = listed(kit, started["id"])
    assert "kept" not in run and run["branch"] not in git(kit.repo, "branch", "--format=%(refname:short)")


def test_a_declined_runs_work_is_kept(kit: Kit) -> None:
    run = kit.run("g1")
    kit.daemon.gate.resolve(run["card"], "decline")
    assert listed(kit, run["id"])["kept"] is True


def test_the_roadmap_takes_only_a_kept_run_of_that_goal(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    kit.road["goals"] = [goal("g1", "A"), goal("g2", "B")]
    first = failed(kit)
    real_roadmap(kit, monkeypatch)
    goals = openwork.roadmap(kit.daemon, kit.space)["goals"]

    def change(one: str, **over: Any) -> Any:
        had = openwork.roadmap(kit.daemon, kit.space)["goals"]
        body = [{**g, **(over if g["id"] == one else {})} for g in had]
        return openwork.change(kit.daemon, kit.space, {"goals": body})["goals"]

    assert goals[0]["status"] == "failed"
    for bad, who in (("agrun_nothing", "g1"), (first["id"], "g2")):
        with pytest.raises(ApiError) as no:
            change(who, status="queued", continues=bad)
        assert no.value.code is not None and no.value.code["code"] == "openwork.roadmap.no_work"
    assert change("g1", status="queued", continues=first["id"])[0]["continues"] == first["id"]
    assert change("g2", title="B2")[0]["continues"] == first["id"]
    assert "continues" not in change("g1", status="proposed")[0]  # gone when it leaves the queue
    assert "continues" not in change("g1", continues=first["id"])[0]
    change("g1", status="queued", continues=first["id"])
    openwork.set_goal_status(kit.daemon, kit.space, "g1", "failed")
    assert "continues" not in openwork.roadmap(kit.daemon, kit.space)["goals"][0]

"""The second merge is checked with the first one in it (LIFECYCLE.md, 6): when the branch moved on since a
run started, the signature runs setup and the checks on the merged result, with the branch alone as the
control, and merges only what passes."""

from __future__ import annotations

import subprocess
import threading
from pathlib import Path
from typing import Any

import pytest

from athena.contracts import AgentRun, Card
from athena.errors import ApiError
from runs_kit import Kit, git, goal, kit, until

__all__ = ["kit"]

CHECK = "python check.py"


class Project:
    """Two goals whose work is fine apart and fails together: the check refuses `a.txt` beside `b.txt`."""

    def __init__(self, kit: Kit, tmp_path: Path, extra: str = "") -> None:
        self.kit, self.log = kit, tmp_path / "checked"
        self.hold, self.go = tmp_path / "hold", tmp_path / "go"
        script = (
            "import time\nfrom pathlib import Path\n"
            f"with open({str(self.log)!r}, 'a') as out:\n    out.write('x')\n"
            f"while Path({str(self.hold)!r}).exists() and not Path({str(self.go)!r}).exists():\n"
            "    time.sleep(0.05)\n"
            "assert not (Path('a.txt').exists() and Path('b.txt').exists()), 'both are here'\n" + extra
        )
        self.commit("check.py", script)
        kit.road["goals"] = [goal("g1", "A"), goal("g2", "B")]

    def commit(self, name: str, text: str) -> None:
        (self.kit.repo / name).write_text(text, encoding="utf-8", newline="\n")
        git(self.kit.repo, "add", "-A")
        git(self.kit.repo, "commit", "-q", "-m", name)

    def run(self, goal_id: str, name: str, text: str = "work\n") -> AgentRun:
        self.kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files={name: text})
        run = self.kit.run(goal_id)
        assert run["status"] == "review", run.get("reason")
        return run

    def both(self) -> tuple[AgentRun, AgentRun]:
        return self.run("g1", "a.txt"), self.run("g2", "b.txt")

    def ran(self) -> int:
        return len(self.log.read_text()) if self.log.exists() else 0


def sign(kit: Kit, run: AgentRun) -> Card:
    return kit.daemon.gate.resolve(run["card"], "approve")


def refused(kit: Kit, run: AgentRun) -> str:
    with pytest.raises(ApiError) as no:
        sign(kit, run)
    assert no.value.code is not None, no.value.reason
    assert kit.daemon.gate.get(run["card"])["state"] == "waiting"
    return no.value.code["code"]


def listed(kit: Kit, run: AgentRun) -> AgentRun:
    return next(r for r in kit.daemon.runs.view(kit.space)["runs"] if r["id"] == run["id"])


def state(kit: Kit) -> tuple[str, str, int]:
    """The person's branch, their folder's changes and the working copies git knows of."""
    copies = git(kit.repo, "worktree", "list", "--porcelain").count("worktree ")
    return git(kit.repo, "rev-parse", "main"), git(kit.repo, "status", "--porcelain"), copies


def test_a_branch_that_has_not_moved_is_merged_at_once(kit: Kit, tmp_path: Path) -> None:
    project = Project(kit, tmp_path)
    run = project.run("g1", "a.txt")
    before = project.ran()
    assert sign(kit, run)["outcome"] == "Merged into main."
    assert project.ran() == before


def test_a_merged_result_that_passes_is_merged(kit: Kit, tmp_path: Path) -> None:
    project = Project(kit, tmp_path)
    first, second = project.run("g1", "a.txt"), project.run("g2", "other.txt")
    sign(kit, first)
    before = project.ran()
    assert sign(kit, second)["state"] == "approved"
    assert project.ran() == before + 1
    assert (kit.repo / "other.txt").exists()
    assert listed(kit, second)["merged_checks"] == [{"command": CHECK, "ok": True}]
    assert "merging" not in listed(kit, second)


def test_a_merged_result_that_fails_is_not_merged(kit: Kit, tmp_path: Path) -> None:
    project = Project(kit, tmp_path)
    first, second = project.both()
    sign(kit, first)
    before = state(kit)
    ran = project.ran()
    assert refused(kit, second) == "runs.merged_check"
    assert project.ran() == ran + 2  # the merged result, then the branch alone
    assert state(kit) == before
    found = listed(kit, second)
    assert found["status"] == "review" and "merging" not in found
    [check] = found["merged_checks"]
    assert (check["command"], check["ok"], check["already"]) == (CHECK, False, False)
    assert "both are here" in check["tail"]
    assert kit.work.status(kit.space, "g2") == "review"
    kit.daemon.gate.resolve(second["card"], "decline")  # and its work can be gone on from
    assert listed(kit, second)["kept"] is True


def test_a_check_the_branch_already_fails_holds_nothing_back(kit: Kit, tmp_path: Path) -> None:
    project = Project(kit, tmp_path)
    run = project.run("g1", "a.txt")
    project.commit("b.txt", "mine\n")
    project.commit("a.txt.note", "mine\n")
    # the branch alone fails now: the check is changed under it
    project.commit("check.py", "raise SystemExit(1)\n")
    outcome = sign(kit, run)["outcome"]
    assert outcome == f"Merged into main. {CHECK} does not pass on main without this run either."
    assert listed(kit, run)["merged_checks"][0]["already"] is True


def test_a_control_that_cannot_run_refuses(kit: Kit, tmp_path: Path) -> None:
    project = Project(kit, tmp_path)
    first, second = project.both()
    sign(kit, first)
    # setup passes only where the run's file is, so never on the branch alone
    kit.road["setup"] = ["python -c \"import sys,os; sys.exit(not os.path.exists('b.txt'))\""]
    before = state(kit)
    assert refused(kit, second) == "runs.merged_unknown"
    assert state(kit) == before


def test_a_setup_that_fails_on_the_merged_result_refuses(kit: Kit, tmp_path: Path) -> None:
    project = Project(kit, tmp_path)
    first, second = project.run("g1", "a.txt"), project.run("g2", "other.txt")
    sign(kit, first)
    kit.road["setup"] = ['python -c "raise SystemExit(3)"']
    assert refused(kit, second) == "runs.merged_setup"


def test_without_checks_it_merges_as_before(kit: Kit, tmp_path: Path) -> None:
    project = Project(kit, tmp_path)
    first, second = project.both()
    sign(kit, first)
    kit.road["checks"] = []
    assert sign(kit, second)["state"] == "approved"


def test_a_conflict_is_found_before_any_check_runs(kit: Kit, tmp_path: Path) -> None:
    project = Project(kit, tmp_path)
    run = project.run("g1", "a.txt")
    project.commit("a.txt", "mine\n")
    ran = project.ran()
    assert refused(kit, run) == "runs.merge_conflict"
    assert project.ran() == ran


class Signing:
    """A signature whose checks are held, in a thread of its own."""

    def __init__(self, project: Project, run: AgentRun) -> None:
        self.kit, self.run, self.out = project.kit, run, dict[str, Any]()
        project.hold.touch()
        before = project.ran()
        self.thread = threading.Thread(target=self._sign)
        self.thread.start()
        until(lambda: project.ran() > before)

    def _sign(self) -> None:
        try:
            self.out["card"] = sign(self.kit, self.run)
        except ApiError as e:
            self.out["code"] = e.code["code"] if e.code else e.reason

    def end(self) -> dict[str, Any]:
        self.thread.join(30)
        assert not self.thread.is_alive()
        return self.out


def two_waiting(kit: Kit, tmp_path: Path) -> tuple[Project, AgentRun]:
    project = Project(kit, tmp_path)
    first, second = project.run("g1", "a.txt"), project.run("g2", "other.txt")
    sign(kit, first)
    return project, second


def test_while_it_checks_the_run_says_so_and_another_run_may_work(kit: Kit, tmp_path: Path) -> None:
    project, run = two_waiting(kit, tmp_path)
    signing = Signing(project, run)
    assert listed(kit, run)["merging"] is True
    with pytest.raises(ApiError, match="already decided"):
        sign(kit, run)
    kit.road["goals"].append(goal("g3", "C"))
    kit.road["checks"] = []
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files={"c.txt": "c"})
    assert kit.run("g3")["status"] == "review"
    project.go.touch()
    assert signing.end()["card"]["state"] == "approved"
    assert "merging" not in listed(kit, run)


def test_a_branch_that_moves_during_the_checks_is_not_merged(kit: Kit, tmp_path: Path) -> None:
    project, run = two_waiting(kit, tmp_path)
    signing = Signing(project, run)
    project.commit("late.txt", "late\n")
    project.go.touch()
    assert signing.end() == {"code": "runs.merge_moved"}
    assert not (kit.repo / "other.txt").exists()
    assert kit.daemon.gate.get(run["card"])["state"] == "waiting"


@pytest.mark.parametrize("how", ["stop", "close_app", "close_project"])
def test_the_checks_are_ended_from_outside_and_the_card_waits(kit: Kit, tmp_path: Path, how: str) -> None:
    project, run = two_waiting(kit, tmp_path)
    before = state(kit)
    signing = Signing(project, run)
    if how == "stop":
        assert kit.daemon.runs.stop(run["id"])["status"] == "review"
    elif how == "close_app":
        kit.daemon.runs.shutdown()
    else:
        kit.daemon.runs.close_space(kit.space)
    assert signing.end() == {"code": "runs.merged_stopped"}
    assert state(kit) == before
    assert kit.daemon.gate.get(run["card"])["state"] == "waiting"
    assert "merging" not in listed(kit, run)


def test_what_a_check_writes_into_the_repository_is_put_back(kit: Kit, tmp_path: Path) -> None:
    project = Project(
        kit,
        tmp_path,
        extra="import subprocess\nif Path('other.txt').exists() and Path('a.txt').exists():\n"
        "    subprocess.run(['git', 'config', 'core.hooksPath', 'planted'], check=True)\n",
    )
    first, second = project.run("g1", "a.txt"), project.run("g2", "other.txt")
    sign(kit, first)
    sign(kit, second)
    found = subprocess.run(
        ["git", "config", "core.hooksPath"], cwd=kit.repo, capture_output=True, text=True, check=False
    )
    assert found.stdout.strip() == ""
    assert listed(kit, second)["restored"] == ["core.hookspath"]


def test_what_a_closed_app_left_of_a_check_is_cleared_at_the_next_start(kit: Kit, tmp_path: Path) -> None:
    project, run = two_waiting(kit, tmp_path)
    row = kit.daemon.store.query("SELECT body, place FROM agent_runs WHERE id = ?", (run["id"],))[0]
    work = kit.data / "spaces" / kit.space / "work" / run["id"]
    left = work.with_name(work.name + ".merged")
    git(kit.repo, "worktree", "add", "-q", "--detach", str(left), "main")
    kit.daemon.store.run(
        "UPDATE agent_runs SET body = ? WHERE id = ?", (row["body"][:-1] + ', "merging": true}', run["id"])
    )
    kit.reopen()
    assert "merging" not in listed(kit, run)
    assert not left.exists() and state(kit)[2] == 2  # the person's checkout and the waiting run's copy
    assert sign(kit, listed(kit, run))["state"] == "approved"
    assert project.ran() > 0

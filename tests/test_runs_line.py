"""Finished runs that wait for the signature stand in a line (ADR 0102): the next one starts from their
work, they are signed in that order, and what is declined is taken out from under the ones on it."""

from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

import pytest

from athena.contracts import AgentRun, Card
from athena.errors import ApiError
from athena.runs.git import Git, GitError
from athena.runs.service import Runs
from athena.runs.store import RunTable
from runs_kit import Kit, git, goal, kit, until

__all__ = ["kit"]

LINES = "one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\nnine\n"
FAILS = 'python -c "raise SystemExit(1)"'


@pytest.fixture(autouse=True)
def goals(kit: Kit) -> None:
    """Four goals, a file of nine lines, and a check that writes down each time it runs."""
    kit.road["goals"] = [goal(f"g{n}", f"Goal {n}") for n in range(1, 5)]
    counted = (kit.data.parent / "ran").as_posix()
    script = f"with open({counted!r}, 'a') as out:\n    out.write('x')\n"
    commit(kit, **{"check.py": script, "lines.txt": LINES})


def ran(kit: Kit) -> int:
    at = kit.data.parent / "ran"
    return len(at.read_text()) if at.exists() else 0


def commit(kit: Kit, **files: str) -> None:
    for name, text in files.items():
        (kit.repo / name).write_text(text, encoding="utf-8", newline="\n")
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", ", ".join(files))


def work(kit: Kit, goal_id: str, **files: str) -> AgentRun:
    """One run whose agent writes `files`."""
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files=files)
    return kit.run(goal_id)


def line(kit: Kit) -> list[AgentRun]:
    """Three finished runs, none signed, each with a file of its own."""
    first = work(kit, "g1", **{"a.txt": "a\n"})
    second = work(kit, "g2", **{"b.txt": "b\n"})
    third = work(kit, "g3", **{"c.txt": "c\n"})
    assert [r["status"] for r in (first, second, third)] == ["review"] * 3
    return [first, second, third]


def listed(kit: Kit, run: AgentRun) -> AgentRun:
    return next(r for r in kit.daemon.runs.view(kit.space)["runs"] if r["id"] == run["id"])


def sign(kit: Kit, run: AgentRun) -> Card:
    return kit.daemon.gate.resolve(listed(kit, run)["card"], "approve")


def decline(kit: Kit, run: AgentRun) -> None:
    kit.daemon.gate.resolve(listed(kit, run)["card"], "decline")


def refused(kit: Kit, run: AgentRun) -> dict[str, Any]:
    with pytest.raises(ApiError) as no:
        sign(kit, run)
    assert no.value.code is not None, no.value.reason
    return dict(no.value.code)


def files(kit: Kit, ref: str) -> set[str]:
    return set(git(kit.repo, "ls-tree", "--name-only", ref).splitlines()) - {"README.md", "check.py"}


def args(kit: Kit, run: AgentRun) -> dict[str, Any]:
    return kit.daemon.gate.get(listed(kit, run)["card"])["args"]


def waiting_cards(kit: Kit) -> list[str]:
    return [c["args"]["goal"] for c in reversed(kit.daemon.gate.list("waiting"))]


# --- where a run starts -----------------------------------------------------------------------------------


def test_a_run_starts_from_the_finished_work_that_waits(kit: Kit) -> None:
    first, second, third = line(kit)
    assert "builds_on" not in first
    assert second["builds_on"] == [first["id"]] and third["builds_on"] == [second["id"], first["id"]]
    assert files(kit, third["branch"]) == {"lines.txt", "a.txt", "b.txt", "c.txt"}
    # what is counted and shown for the signature is its own work alone
    assert third["changed"] == {"files": 1, "added": 1, "removed": 0}
    assert args(kit, third)["paths"] == ["c.txt"]
    assert args(kit, third)["builds_on"] == [
        {"run": second["id"], "goal": "Goal 2"},
        {"run": first["id"], "goal": "Goal 1"},
    ]
    assert "builds_on" not in args(kit, first)


def test_the_agent_is_told_which_goals_are_in_its_copy(kit: Kit) -> None:
    line(kit)
    briefs = [seen["brief"] for seen in kit.fakes.seen()]
    assert "finished and wait" not in briefs[0]
    assert "are finished and wait for a person's signature" in briefs[2]
    assert briefs[2].index("- Goal 1") < briefs[2].index("- Goal 2")
    assert "I added" not in briefs[2]  # never another agent's words


def test_a_night_builds_each_piece_on_the_last(kit: Kit) -> None:
    from test_runs import night

    built = []
    for n in range(1, 4):
        kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files={f"{n}.txt": f"{n}\n"})
        run = night(kit, 23)
        assert run is not None and run["status"] == "review"
        built.append(run)
    assert files(kit, built[-1]["branch"]) == {"lines.txt", "1.txt", "2.txt", "3.txt"}
    assert waiting_cards(kit) == ["Goal 1", "Goal 2", "Goal 3"]


def test_only_work_that_waits_is_started_from(kit: Kit) -> None:
    kit.road["checks"] = [FAILS]
    failed = work(kit, "g1", **{"a.txt": "a\n"})
    assert failed["status"] == "failed"
    kit.road["checks"] = []
    second = work(kit, "g2", **{"b.txt": "b\n"})
    assert "builds_on" not in second and files(kit, second["branch"]) == {"lines.txt", "b.txt"}
    decline(kit, second)
    third = work(kit, "g3", **{"c.txt": "c\n"})
    assert "builds_on" not in third and files(kit, third["branch"]) == {"lines.txt", "c.txt"}


def test_a_run_starts_from_the_branch_as_it_is_now_too(kit: Kit) -> None:
    first = work(kit, "g1", **{"a.txt": "a\n"})
    commit(kit, **{"mine.txt": "mine\n"})
    second = work(kit, "g2", **{"b.txt": "b\n"})
    assert second["builds_on"] == [first["id"]]
    assert files(kit, second["branch"]) == {"lines.txt", "a.txt", "mine.txt", "b.txt"}
    assert second["changed"]["files"] == 1


def test_work_that_conflicts_with_the_branch_is_left_out_and_named(kit: Kit) -> None:
    first = work(kit, "g1", **{"lines.txt": LINES.replace("five", "FIVE")})
    commit(kit, **{"lines.txt": LINES.replace("five", "5")})
    second = work(kit, "g2", **{"b.txt": "b\n"})
    assert second["status"] == "review" and "builds_on" not in second
    assert second["left_out"] == [first["id"]]
    assert sign(kit, second)["state"] == "approved"  # it does not stand on the other, so it need not wait


def test_a_run_of_another_branch_is_not_started_from(kit: Kit) -> None:
    work(kit, "g1", **{"a.txt": "a\n"})
    git(kit.repo, "checkout", "-q", "-b", "other")
    second = work(kit, "g2", **{"b.txt": "b\n"})
    assert "builds_on" not in second and files(kit, second["branch"]) == {"lines.txt", "b.txt"}


def test_changing_nothing_is_measured_from_where_it_started(kit: Kit) -> None:
    work(kit, "g1", **{"a.txt": "a\n"})
    second = work(kit, "g2", **{"a.txt": "a\n"})  # the work is there already
    assert second["reason_code"]["code"] == "runs.nothing_changed"
    branches = git(kit.repo, "branch", "--format=%(refname:short)").splitlines()
    assert second["branch"] not in branches


def test_going_on_from_earlier_work_starts_from_the_line_too(kit: Kit) -> None:
    kit.road["checks"] = [FAILS]
    half = work(kit, "g2", **{"half.txt": "half\n"})
    kit.road["checks"] = []
    first = work(kit, "g1", **{"a.txt": "a\n"})
    kit.road["goals"][1].update(status="queued", continues=half["id"])
    second = work(kit, "g2", **{"b.txt": "b\n"})
    assert second["status"] == "review" and second["builds_on"] == [first["id"]]
    assert files(kit, second["branch"]) == {"lines.txt", "a.txt", "half.txt", "b.txt"}
    assert args(kit, second)["paths"] == ["b.txt", "half.txt"]


def test_going_on_keeps_what_the_earlier_work_stood_on_apart_from_its_own(kit: Kit) -> None:
    first = work(kit, "g1", **{"a.txt": "a\n"})
    kit.road["checks"] = [FAILS]
    half = work(kit, "g2", **{"same.txt": "half\n"})
    kit.road["checks"] = []
    third = work(kit, "g3", **{"same.txt": "another\n"})  # does not go together with the earlier work
    kit.road["goals"][1].update(status="queued", continues=half["id"])
    second = work(kit, "g2", **{"b.txt": "b\n"})
    assert second["status"] == "review", second.get("reason")
    # the first run's work is in it and is not signed with it
    assert second["builds_on"] == [first["id"]] and second["left_out"] == [third["id"]]
    assert args(kit, second)["paths"] == ["b.txt", "same.txt"]
    assert refused(kit, second)["values"] == {"goal": "Goal 1"}


def test_going_on_from_work_that_conflicts_with_the_line_goes_on_without_it(kit: Kit) -> None:
    kit.road["checks"] = [FAILS]
    half = work(kit, "g2", **{"same.txt": "half\n"})
    kit.road["checks"] = []
    first = work(kit, "g1", **{"same.txt": "another\n"})
    kit.road["goals"][1].update(status="queued", continues=half["id"])
    second = work(kit, "g2", **{"b.txt": "b\n"})
    assert second["status"] == "review", second.get("reason")
    assert "builds_on" not in second and second["left_out"] == [first["id"]]


@pytest.mark.parametrize("ended", ["declined", "failed"])
def test_going_on_works_once_all_that_the_work_stood_on_is_signed(kit: Kit, ended: str) -> None:
    first = work(kit, "g1", **{"a.txt": "a\n"})
    kit.road["checks"] = [FAILS] if ended == "failed" else []
    half = work(kit, "g2", **{"half.txt": "half\n"})
    kit.road["checks"] = []
    sign(kit, first)
    if ended == "declined":
        decline(kit, half)
    kit.road["goals"][1].update(status="queued", continues=half["id"])
    second = work(kit, "g2", **{"b.txt": "b\n"})
    assert second["status"] == "review", second.get("reason")
    assert args(kit, second)["paths"] == ["b.txt", "half.txt"]
    assert sign(kit, second)["state"] == "approved"
    assert files(kit, "main") == {"lines.txt", "a.txt", "half.txt", "b.txt"}


def test_going_on_brings_nothing_back_that_the_person_took_out(kit: Kit) -> None:
    commit(kit, **{"mine.txt": "mine\n"})
    kit.road["checks"] = [FAILS]
    half = work(kit, "g1", **{"half.txt": "half\n"})
    kit.road["checks"] = []
    git(kit.repo, "reset", "-q", "--hard", "HEAD~1")
    kit.road["goals"][0].update(status="queued", continues=half["id"])
    first = work(kit, "g1", **{"a.txt": "a\n"})
    assert args(kit, first)["paths"] == ["a.txt", "half.txt"]
    assert files(kit, first["branch"]) == {"lines.txt", "half.txt", "a.txt"}


def test_going_on_from_work_the_branch_has_by_now(kit: Kit) -> None:
    first = work(kit, "g1", **{"a.txt": "a\n"})
    kit.road["checks"] = [FAILS]
    half = work(kit, "g2", **{"half.txt": "half\n"})
    kit.road["checks"] = []
    git(kit.repo, "cherry-pick", half["branch"])
    decline(kit, first)
    kit.road["goals"][1].update(status="queued", continues=half["id"])
    second = work(kit, "g2", **{"b.txt": "b\n"})
    assert second["status"] == "review", second.get("reason")
    assert args(kit, second)["paths"] == ["b.txt"]


# --- signing ----------------------------------------------------------------------------------------------


def test_a_run_is_signed_after_the_work_it_stands_on(kit: Kit) -> None:
    first, second, third = line(kit)
    before = git(kit.repo, "rev-parse", "HEAD")
    assert refused(kit, third) == {"code": "runs.merge_order", "values": {"goal": "Goal 1"}}
    assert refused(kit, second)["values"] == {"goal": "Goal 1"}
    assert git(kit.repo, "rev-parse", "HEAD") == before
    sign(kit, first)
    assert refused(kit, third)["values"] == {"goal": "Goal 2"}
    assert waiting_cards(kit) == ["Goal 2", "Goal 3"]


def test_signing_a_line_in_order_asks_no_check_again(kit: Kit) -> None:
    runs = line(kit)
    checked = ran(kit)
    for run in runs:
        assert sign(kit, run)["outcome"] == "Merged into main."
    assert ran(kit) == checked  # each merged result is what its checks saw
    assert files(kit, "main") == {"lines.txt", "a.txt", "b.txt", "c.txt"}
    assert [listed(kit, r)["status"] for r in runs] == ["done"] * 3
    # and the next one starts from the branch alone
    assert "builds_on" not in work(kit, "g4", **{"d.txt": "d\n"})


def test_a_line_signed_after_the_person_committed_is_checked_with_their_work(kit: Kit) -> None:
    first, second, _ = line(kit)
    commit(kit, **{"mine.txt": "mine\n"})
    for run in (first, second):
        checked = ran(kit)
        assert sign(kit, run)["state"] == "approved"
        assert ran(kit) == checked + 1
    assert listed(kit, second)["merged_checks"] == [{"command": "python check.py", "ok": True}]


def test_work_merged_by_hand_holds_nothing_up(kit: Kit) -> None:
    first, second, _ = line(kit)
    git(kit.repo, "merge", "--no-ff", "-q", "-m", "by hand", first["branch"])
    assert sign(kit, second)["state"] == "approved"
    assert sign(kit, first)["outcome"] == "It was merged already."


# --- declining --------------------------------------------------------------------------------------------


def test_what_is_declined_is_taken_out_from_under_the_runs_on_it(kit: Kit) -> None:
    first, second, third = line(kit)
    old = listed(kit, third)["card"]
    decline(kit, second)
    third = listed(kit, third)
    assert third["status"] == "review" and third["builds_on"] == [first["id"]]
    assert third["taken_off"] == [second["id"]]
    assert files(kit, third["branch"]) == {"lines.txt", "a.txt", "c.txt"}
    assert third["changed"] == {"files": 1, "added": 1, "removed": 0}
    copy = kit.data / "spaces" / kit.space / "work" / third["id"]
    assert (copy / "c.txt").exists() and not (copy / "b.txt").exists()
    assert git(copy, "status", "--porcelain") == ""
    # the card it had asked for something else
    assert kit.daemon.gate.get(old)["state"] == "superseded" and third["card"] != old
    assert waiting_cards(kit) == ["Goal 1", "Goal 3"]
    assert args(kit, third)["taken_off"] == [{"run": second["id"], "goal": "Goal 2"}]

    sign(kit, first)
    checked = ran(kit)
    assert sign(kit, third)["state"] == "approved"
    assert ran(kit) == checked + 1  # its checks never saw it without the declined work
    assert files(kit, "main") == {"lines.txt", "a.txt", "c.txt"}


def test_declining_the_first_leaves_the_rest_standing(kit: Kit) -> None:
    first, second, third = line(kit)
    decline(kit, first)
    assert "builds_on" not in listed(kit, second)
    assert listed(kit, third)["builds_on"] == [second["id"]]
    assert files(kit, third["branch"]) == {"lines.txt", "b.txt", "c.txt"}
    for run in (second, third):
        assert sign(kit, run)["state"] == "approved"
    assert files(kit, "main") == {"lines.txt", "b.txt", "c.txt"}
    # and what starts now has nothing of it
    assert "a.txt" not in files(kit, work(kit, "g4", **{"d.txt": "d\n"})["branch"])


def test_work_that_does_not_stand_alone_goes_with_what_it_was_built_on(kit: Kit) -> None:
    first = work(kit, "g1", **{"a.txt": "a\n"})
    second = work(kit, "g2", **{"new.txt": LINES})
    third = work(kit, "g3", **{"new.txt": LINES.replace("five", "FIVE")})  # a file only the second made
    fourth = work(kit, "g4", **{"d.txt": "d\n"})
    decline(kit, second)
    ended = listed(kit, third)
    assert ended["status"] == "failed" and "kept" not in ended
    assert ended["reason_code"] == {"code": "runs.base_declined", "values": {"goal": "Goal 2"}}
    assert kit.work.status(kit.space, "g3") == "failed"
    # the one after it is taken off both
    last = listed(kit, fourth)
    assert last["status"] == "review" and last["builds_on"] == [first["id"]]
    assert files(kit, last["branch"]) == {"lines.txt", "a.txt", "d.txt"}
    assert waiting_cards(kit) == ["Goal 1", "Goal 4"]


def test_nothing_starts_from_work_its_checks_have_not_passed_since(kit: Kit) -> None:
    first, second, _ = line(kit)
    decline(kit, first)
    fourth = work(kit, "g4", **{"d.txt": "d\n"})
    assert "builds_on" not in fourth and len(fourth["left_out"]) == 2
    assert files(kit, fourth["branch"]) == {"lines.txt", "d.txt"}
    # signed, it is checked; the next one starts from the branch with it, and from the fourth
    sign(kit, second)
    kit.road["goals"].append(goal("g5", "Goal 5"))
    fifth = work(kit, "g5", **{"e.txt": "e\n"})
    assert fifth["builds_on"] == [fourth["id"]]
    assert files(kit, fifth["branch"]) == {"lines.txt", "b.txt", "d.txt", "e.txt"}


def test_a_project_without_checks_starts_from_all_that_waits(kit: Kit) -> None:
    kit.road["checks"] = []
    first, second, third = line(kit)
    decline(kit, first)
    fourth = work(kit, "g4", **{"d.txt": "d\n"})
    assert fourth["builds_on"] == [third["id"], second["id"]]


def test_a_run_whose_base_is_declined_while_it_works_is_taken_off_it(kit: Kit, tmp_path: Path) -> None:
    first = work(kit, "g1", **{"a.txt": "a\n"})
    hold, go = tmp_path / "hold", tmp_path / "go"
    kit.road["checks"] = [
        'python -c "import time, pathlib as p; '
        f"p.Path(r'{hold}').touch(); "
        f"[time.sleep(0.05) for _ in iter(lambda: p.Path(r'{go}').exists(), True)]\""
    ]
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files={"b.txt": "b\n"})
    started = kit.daemon.runs.begin(kit.space, "g2")
    assert started["builds_on"] == [first["id"]]
    until(hold.exists)
    decline(kit, first)
    go.touch()
    second = kit.ended(started["id"])
    assert second["status"] == "review" and "builds_on" not in second
    assert second["taken_off"] == [first["id"]]
    assert files(kit, second["branch"]) == {"lines.txt", "b.txt"}
    assert len(waiting_cards(kit)) == 1


def test_what_git_could_not_take_off_then_is_taken_off_at_the_signature(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    first, second, _ = line(kit)
    lift = Runs._lift

    def broken(*args: Any) -> Any:
        raise GitError("the disk is full")

    monkeypatch.setattr(Runs, "_lift", broken)
    decline(kit, first)
    assert listed(kit, second)["builds_on"] == [first["id"]]
    stuck = refused(kit, second)
    assert stuck == {"code": "runs.base_stuck", "values": {"why": "the disk is full"}}
    # and nothing starts from it meanwhile
    assert files(kit, work(kit, "g4", **{"d.txt": "d\n"})["branch"]) == {"lines.txt", "d.txt"}
    monkeypatch.setattr(Runs, "_lift", lift)
    assert sign(kit, second)["state"] == "superseded"  # nothing merged: it has a new card to be read
    assert files(kit, "main") == {"lines.txt"}
    assert sign(kit, second)["state"] == "approved" and files(kit, "main") == {"lines.txt", "b.txt"}


def test_a_run_that_could_not_be_moved_brings_what_was_declined_in_by_no_other(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    first, second, third = line(kit)
    stand_on = Git.stand_on

    def held_open(self: Git, copy: Any, sha: str) -> None:
        if copy.root.name == second["id"]:
            raise GitError("a file of its copy is open in another program")
        stand_on(self, copy, sha)

    with monkeypatch.context() as patch:
        patch.setattr(Git, "stand_on", held_open)
        decline(kit, first)
    # the third is not said to be off the declined work while the second under it still holds it
    assert listed(kit, third)["builds_on"] == [second["id"], first["id"]]
    assert refused(kit, third) == {"code": "runs.merge_order", "values": {"goal": "Goal 2"}}
    assert sign(kit, second)["state"] == "superseded"  # both are moved now, and have new cards
    assert listed(kit, third)["builds_on"] == [second["id"]]
    assert listed(kit, third)["taken_off"] == listed(kit, second)["taken_off"] == [first["id"]]
    for run in (second, third):
        assert sign(kit, run)["state"] == "approved"
    assert files(kit, "main") == {"lines.txt", "b.txt", "c.txt"}


def test_going_on_from_work_leaves_out_what_was_declined_under_it(kit: Kit) -> None:
    first = work(kit, "g1", **{"a.txt": "a\n"})
    kit.road["checks"] = [FAILS]
    half = work(kit, "g2", **{"half.txt": "half\n"})
    assert half["builds_on"] == [first["id"]] and half["status"] == "failed"
    kit.road["checks"] = []
    decline(kit, first)
    kit.road["goals"][1].update(status="queued", continues=half["id"])
    second = work(kit, "g2", **{"b.txt": "b\n"})
    assert second["status"] == "review", second.get("reason")
    assert files(kit, second["branch"]) == {"lines.txt", "half.txt", "b.txt"}


# --- what the person does in git meanwhile ----------------------------------------------------------------


def test_a_merge_taken_back_does_not_return_with_the_next_signature(kit: Kit) -> None:
    first, second, third = line(kit)
    sign(kit, first)
    git(kit.repo, "reset", "-q", "--hard", "HEAD~1")
    assert sign(kit, second)["state"] == "superseded"  # a new card, without it
    assert files(kit, "main") == {"lines.txt"}
    assert listed(kit, second)["taken_off"] == [first["id"]]
    assert listed(kit, third)["builds_on"] == [second["id"]]
    for run in (second, third):
        assert sign(kit, run)["state"] == "approved"
    assert files(kit, "main") == {"lines.txt", "b.txt", "c.txt"}


def test_a_commit_written_anew_does_not_return_with_the_work_that_started_from_it(kit: Kit) -> None:
    commit(kit, **{"mine.txt": "mine\n", "by-mistake.txt": "not meant to be here\n"})
    first, second, third = line(kit)
    git(kit.repo, "rm", "-q", "by-mistake.txt")
    git(kit.repo, "commit", "-q", "--amend", "-m", "mine")
    # nothing new starts from it either
    fourth = work(kit, "g4", **{"d.txt": "d\n"})
    assert fourth["left_out"] == [third["id"], second["id"], first["id"]]
    assert files(kit, fourth["branch"]) == {"lines.txt", "mine.txt", "d.txt"}
    for run in (first, second, third):
        checked = ran(kit)
        assert sign(kit, run)["state"] == "approved"
        assert ran(kit) == checked + 1  # its checks saw it on the commit as it was
    assert files(kit, "main") == {"lines.txt", "mine.txt", "a.txt", "b.txt", "c.txt"}
    assert "by-mistake.txt" not in git(kit.repo, "log", "--format=", "--name-only", "main").splitlines()


def test_a_line_goes_on_after_a_pull_with_rebase(kit: Kit) -> None:
    commit(kit, **{"mine.txt": "mine\n"})
    first = work(kit, "g1", **{"lines.txt": LINES + "ten\n"})
    second = work(kit, "g2", **{"lines.txt": LINES + "ten\neleven\n"})
    third = work(kit, "g3", **{"lines.txt": LINES + "ten\neleven\ntwelve\n"})
    sign(kit, first)
    git(kit.repo, "checkout", "-q", "-b", "theirs", "HEAD~2")
    commit(kit, **{"theirs.txt": "theirs\n"})
    git(kit.repo, "checkout", "-q", "main")
    git(kit.repo, "rebase", "-q", "theirs")  # what they started from and the first are other commits now
    fourth = work(kit, "g4", **{"d.txt": "d\n"})
    assert fourth["builds_on"] == [third["id"], second["id"]] and "left_out" not in fourth
    assert args(kit, fourth)["paths"] == ["d.txt"]
    for run in (second, third, fourth):
        assert sign(kit, run)["state"] == "approved"
    assert files(kit, "main") == {"lines.txt", "mine.txt", "theirs.txt", "d.txt"}
    assert git(kit.repo, "show", "main:lines.txt").splitlines()[-3:] == ["ten", "eleven", "twelve"]


def test_after_a_rebase_too_nothing_starts_from_what_stands_on_work_left_out(kit: Kit) -> None:
    first = work(kit, "g1", **{"a.txt": "a\n"})
    second = work(kit, "g2", **{"lines.txt": LINES + "hers\n"})
    third = work(kit, "g3", **{"c.txt": "c\n"})
    sign(kit, first)
    git(kit.repo, "checkout", "-q", "-b", "theirs", "HEAD~1")
    commit(kit, **{"lines.txt": LINES + "theirs\n"})
    git(kit.repo, "checkout", "-q", "main")
    git(kit.repo, "rebase", "-q", "theirs")
    fourth = work(kit, "g4", **{"d.txt": "d\n"})
    assert "builds_on" not in fourth and fourth["left_out"] == [third["id"], second["id"]]


def test_a_decline_ends_nothing_that_only_meets_a_commit_of_the_persons(kit: Kit) -> None:
    first = work(kit, "g1", **{"a.txt": "a\n"})
    second = work(kit, "g2", **{"lines.txt": LINES.replace("five", "FIVE")})
    commit(kit, **{"lines.txt": LINES.replace("five", "5")})
    decline(kit, first)
    assert listed(kit, second)["status"] == "review" and "builds_on" not in listed(kit, second)
    assert refused(kit, second)["code"] == "runs.merge_conflict"  # and that is what stands in its way


def test_a_decline_ends_nothing_that_stands_on_a_commit_the_person_wrote_anew(kit: Kit) -> None:
    commit(kit, **{"mine.txt": LINES})
    first = work(kit, "g1", **{"a.txt": "a\n"})
    second = work(kit, "g2", **{"mine.txt": LINES.replace("five", "FIVE")})
    git(kit.repo, "commit", "-q", "--amend", "-m", "mine, in better words")
    decline(kit, first)
    assert listed(kit, second)["status"] == "review" and "builds_on" not in listed(kit, second)
    assert sign(kit, second)["state"] == "approved" and files(kit, "main") == {"lines.txt", "mine.txt"}
    assert "FIVE" in git(kit.repo, "show", "main:mine.txt")


def test_work_the_person_took_into_the_branch_themselves_counts_as_in(kit: Kit) -> None:
    commit(kit, **{"mine.txt": "mine\n"})
    first = work(kit, "g1", **{"a.txt": "a\n"})
    git(kit.repo, "reset", "-q", "--hard", "HEAD~1")
    git(kit.repo, "cherry-pick", first["branch"])
    second = work(kit, "g2", **{"b.txt": "b\n"})
    assert "left_out" not in second and files(kit, second["branch"]) == {"lines.txt", "a.txt", "b.txt"}
    assert sign(kit, first)["outcome"] == "It was merged already."


def test_a_decline_ends_nothing_the_person_merged_as_one_commit(kit: Kit) -> None:
    first = work(kit, "g1", **{"new.txt": LINES})
    second = work(kit, "g2", **{"new.txt": LINES.replace("five", "FIVE")})  # a file only the first made
    git(kit.repo, "merge", "-q", "--squash", second["branch"])
    git(kit.repo, "commit", "-q", "-m", "both")
    decline(kit, first)
    assert listed(kit, second)["status"] == "review"
    assert sign(kit, second)["outcome"] == "It was merged already."
    assert kit.work.status(kit.space, "g2") == "done"


# --- work whose checks fail with the branch ---------------------------------------------------------------

NOT_BOTH = (
    "from pathlib import Path\nassert not (Path('a.txt').exists() and Path('mine.txt').exists()), 'both'\n"
)


def test_nothing_starts_from_work_whose_checks_failed_at_its_signature(kit: Kit) -> None:
    commit(kit, **{"check.py": NOT_BOTH})
    first = work(kit, "g1", **{"a.txt": "a\n"})
    second = work(kit, "g2", **{"b.txt": "b\n"})
    commit(kit, **{"mine.txt": "mine\n"})
    assert refused(kit, first)["code"] == "runs.merged_check"
    # nor from what stands on it
    third = work(kit, "g3", **{"c.txt": "c\n"})
    assert third["status"] == "review" and third["left_out"] == [second["id"], first["id"]]


def test_one_run_at_most_fails_of_work_that_fails_with_the_branch(kit: Kit) -> None:
    commit(kit, **{"check.py": NOT_BOTH})
    first = work(kit, "g1", **{"a.txt": "a\n"})
    commit(kit, **{"mine.txt": "mine\n"})
    second = work(kit, "g2", **{"b.txt": "b\n"})
    assert second["reason_code"]["code"] == "runs.check_failed_before"
    third = work(kit, "g3", **{"c.txt": "c\n"})
    assert third["status"] == "review" and third["left_out"] == [first["id"]]
    # on another commit of theirs nobody knows, so it is tried again
    git(kit.repo, "rm", "-q", "mine.txt")
    git(kit.repo, "commit", "-q", "-m", "not needed")
    fourth = work(kit, "g4", **{"d.txt": "d\n"})
    assert fourth["status"] == "review" and fourth["builds_on"] == [third["id"], first["id"]]


def test_a_project_closed_lifts_nothing(kit: Kit) -> None:
    runs = line(kit)
    heads = [git(kit.repo, "rev-parse", r["branch"]) for r in runs]
    for card in kit.daemon.gate.list("waiting"):  # as a close withdraws them, the newest first
        kit.daemon.gate.withdraw(card["id"], "closed", declined=True)
    assert [listed(kit, r)["status"] for r in runs] == ["stopped"] * 3
    assert heads == [git(kit.repo, "rev-parse", r["branch"]) for r in runs]


def test_a_declined_line_the_app_closed_on_is_settled_at_the_next_start(kit: Kit) -> None:
    first, second, third = line(kit)
    # as if the app had closed right after the first two were declined
    for run in (first, second):
        kit.daemon.store.run("UPDATE cards SET state = 'declined' WHERE id = ?", (run["card"],))
    kit.reopen()
    assert [listed(kit, r)["status"] for r in (first, second, third)] == ["stopped", "stopped", "review"]
    assert "builds_on" not in listed(kit, third)
    assert files(kit, third["branch"]) == {"lines.txt", "c.txt"}
    assert waiting_cards(kit) == ["Goal 3"]


def test_a_card_signed_while_what_it_stands_on_is_declined_merges_nothing_of_it(kit: Kit) -> None:
    first, second, _ = line(kit)
    out: list[Any] = []

    def signing() -> None:
        try:
            out.append(sign(kit, second)["state"])
        except ApiError as e:
            out.append(e.code["code"] if e.code else e.reason)

    threads = [threading.Thread(target=signing), threading.Thread(target=decline, args=(kit, first))]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(60)
    assert out[0] in ("runs.merge_order", "superseded", "already decided")
    assert "a.txt" not in files(kit, "main") and "b.txt" not in files(kit, "main")
    # one card asks for it, and it goes
    assert len([c for c in kit.daemon.gate.list("waiting") if c["args"]["run"] == second["id"]]) == 1
    assert sign(kit, second)["state"] == "approved" and files(kit, "main") == {"lines.txt", "b.txt"}


def test_a_line_from_before_is_taken_together(kit: Kit) -> None:
    # two runs an earlier version started from the branch alone: the next one starts from both
    first = work(kit, "g1", **{"a.txt": "a\n"})
    table = RunTable(kit.daemon.store)
    row = table.get(first["id"])
    assert row is not None
    row.status = "stopped"
    table.save(row)
    second = work(kit, "g2", **{"b.txt": "b\n"})
    row.status = "review"
    table.save(row)
    third = work(kit, "g3", **{"c.txt": "c\n"})
    assert third["builds_on"] == [second["id"], first["id"]]
    assert files(kit, third["branch"]) == {"lines.txt", "a.txt", "b.txt", "c.txt"}


def test_the_export_carries_the_line_and_no_commit_of_it(kit: Kit) -> None:
    from athena.export import from_folder

    first, second, _ = line(kit)
    carried = {r["id"]: r for r in from_folder(kit.data)["data"]["agent_runs"]}
    assert carried[second["id"]]["body"]["builds_on"] == [first["id"]]
    assert "unchecked" not in json.dumps(carried)

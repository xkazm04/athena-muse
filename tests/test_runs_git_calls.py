"""How many git processes a run starts, held to a limit, and the questions `athena.runs.git` asks git at
once answering as each did by itself. Starting git is nearly all a run's own time and its tests' time."""

from __future__ import annotations

import collections
import os
import subprocess
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import pytest

from athena.runs.git import Git
from runs_kit import Kit, git, goal, kit, make_repo

__all__ = ["kit"]

#: Counted 24 Dec 2026 on Windows with git 2.56, the same on every run: no setup, one check, no submodule.
#: Before the questions were joined these were 23, 17 and 35. A question asked again on purpose, just
#: before the merge, is in the last. Raise one only for a question that has to be asked.
#: Three more for each merge since 28 Dec 2026: whether the piece is in, its branch removed, its number.
MOST_TO_REVIEW, MOST_TO_MERGE, MOST_TO_CHECKED_MERGE = 18, 15, 28
#: Counted 26 Dec 2026, the same way: a run that starts from the work of one that waits (ADR 0102), its
#: merge right after that one's, and taking it off that one's work when that is declined. The last asks
#: whether the branch has the declined work by another way (a cherry-pick) before anything is moved.
MOST_ON_ANOTHER, MOST_TO_MERGE_NEXT, MOST_TO_TAKE_OFF = 20, 15, 17


@contextmanager
def started(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[str]]:
    """The git commands started meanwhile, by whichever module and thread, as `rev-parse` or `commit`."""
    found: list[str] = []
    real = subprocess.Popen.__init__

    def init(self: Any, args: Any, *more: Any, **named: Any) -> None:
        words = [args] if isinstance(args, str) else [str(a) for a in args]
        if os.path.basename(words[0]).lower() in ("git", "git.exe"):
            found.append(_command(words[1:]))
        real(self, args, *more, **named)

    with monkeypatch.context() as patch:
        patch.setattr(subprocess.Popen, "__init__", init)
        yield found


def _command(words: list[str]) -> str:
    left = iter(words)
    for word in left:
        if word == "-c":
            next(left)
        elif not word.startswith("-"):
            return word
    return ""


def within(found: list[str], most: int) -> None:
    asked = ", ".join(f"{n} {name}" for name, n in collections.Counter(found).most_common())
    assert found, "no git was counted: the counter no longer sees it"
    assert len(found) <= most, f"{len(found)} git processes, {most} at most: {asked}"


def test_a_run_and_its_merge_start_no_more_git_than_they_need(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    kit.road["goals"] = [goal("g1", "A"), goal("g2", "B")]
    with started(monkeypatch) as to_review:
        first = kit.run("g1")
    assert first["status"] == "review", first.get("reason")
    with started(monkeypatch) as to_merge:
        kit.daemon.gate.resolve(first["card"], "approve")

    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files={"b.txt": "work\n"})
    kit.road["checks"] = ['python -c "pass"']
    second = kit.run("g2")
    assert second["status"] == "review", second.get("reason")
    (kit.repo / "mine.txt").write_text("mine\n", encoding="utf-8")
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", "mine")
    with started(monkeypatch) as to_checked:  # the branch moved on: the merged result is checked first
        kit.daemon.gate.resolve(second["card"], "approve")
    assert kit.work.status(kit.space, "g1") == kit.work.status(kit.space, "g2") == "done"
    within(to_review, MOST_TO_REVIEW)
    within(to_merge, MOST_TO_MERGE)
    within(to_checked, MOST_TO_CHECKED_MERGE)


def test_a_line_starts_no_more_git_than_it_needs(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    kit.road["goals"] = [goal(f"g{n}", f"Goal {n}") for n in range(1, 5)]
    kit.road["checks"] = ['python -c "pass"']

    def run(n: int) -> str:
        kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files={f"{n}.txt": "work\n"})
        ended = kit.run(f"g{n}")
        assert ended["status"] == "review", ended.get("reason")
        return ended["card"]

    first = run(1)
    with started(monkeypatch) as on_another:
        second = run(2)
    kit.daemon.gate.resolve(first, "approve")
    with started(monkeypatch) as to_merge:
        kit.daemon.gate.resolve(second, "approve")
    third = run(3)
    run(4)
    with started(monkeypatch) as to_take_off:
        kit.daemon.gate.resolve(third, "decline")
    assert [r["status"] for r in kit.daemon.runs.view(kit.space)["runs"]] == [
        "review",
        "stopped",
        "done",
        "done",
    ]
    within(on_another, MOST_ON_ANOTHER)
    within(to_merge, MOST_TO_MERGE_NEXT)
    within(to_take_off, MOST_TO_TAKE_OFF)


@pytest.fixture
def repo(tmp_path: Path) -> tuple[Git, Path]:
    return Git(tmp_path / "no-hooks"), make_repo(tmp_path / "repo")


def test_where_a_folder_stands_is_what_git_says_of_each_part(repo: tuple[Git, Path]) -> None:
    asking, top = repo
    sha = git(top, "rev-parse", "HEAD")
    (top / "inside").mkdir()
    found, *head = asking.where(top / "inside")
    assert found.samefile(top) and head == [sha, "main"]
    git(top, "tag", "main")  # git then tells the branch from the tag, as `symbolic-ref --short` does
    assert asking.head(top) == (sha, git(top, "symbolic-ref", "--short", "HEAD")) == (sha, "heads/main")
    git(top, "update-ref", "refs/tags/HEAD", "HEAD")  # what `HEAD` names is no longer one thing
    assert asking.head(top) == (sha, "heads/main") == asking.where(top)[1:]
    git(top, "update-ref", "-d", "refs/tags/HEAD")
    git(top, "checkout", "-q", "--detach")
    assert asking.head(top) == (sha, None) == asking.where(top)[1:]


@pytest.mark.parametrize("name", ["MERGE_HEAD", "rebase-merge", "rebase-apply", "CHERRY_PICK_HEAD"])
def test_each_thing_under_way_is_seen(repo: tuple[Git, Path], name: str) -> None:
    asking, top = repo
    assert asking.unclean(top) is None
    (top / ".git" / name).write_text("", encoding="utf-8")
    assert asking.unclean(top) == "busy"


def test_a_commit_is_inside_the_branch_or_not_or_gone(repo: tuple[Git, Path]) -> None:
    asking, top = repo
    base = git(top, "rev-parse", "HEAD")
    git(top, "checkout", "-q", "-b", "work")
    git(top, "commit", "-q", "--allow-empty", "-m", "work")
    work = git(top, "rev-parse", "HEAD")
    assert asking.merged_or_gone(top, base, "main") is True
    assert asking.merged_or_gone(top, work, "main") is False
    assert asking.merged_or_gone(top, "1" * 40, "main") is None
    assert asking.merged_or_gone(top, work, "no-such-branch") is False  # the branch is gone, not the work

    # the same change in a commit of the branch's own, and more on the same line since
    (top / "README.md").write_text("# Tiny\nmore\n", encoding="utf-8")
    git(top, "commit", "-q", "-am", "more")
    more = git(top, "rev-parse", "HEAD")
    git(top, "checkout", "-q", "-b", "other", base)
    assert not asking.taken_in(top, base, more, "other")
    git(top, "commit", "-q", "--allow-empty", "-m", "before it")
    git(top, "cherry-pick", more)
    (top / "README.md").write_text("# Tiny\nmore of it\n", encoding="utf-8")
    git(top, "commit", "-q", "-am", "more of it")
    assert asking.taken_in(top, base, more, "other") and asking.taken_in(top, base, more, "work")
    assert not asking.taken_in(top, base, "1" * 40, "other")
    git(top, "checkout", "-q", "work")
    git(top, "reset", "-q", "--hard", work)

    assert not asking.reached(top, "main", base, [base, work])
    git(top, "branch", "-f", "main", "work")
    assert asking.reached(top, "main", base, [base, work])
    assert not asking.reached(top, "main", base, [base])  # it was there at the start
    assert not asking.reached(top, "main", base, [])
    assert asking.reached(top, "main", "1" * 40, [work])  # no base to tell by: said, not passed over
    assert not asking.reached(top, "no-such-branch", base, [work])


def test_each_repository_of_a_test_is_its_own(tmp_path: Path) -> None:
    one, other = make_repo(tmp_path / "one"), make_repo(tmp_path / "other")
    was = git(other, "rev-parse", "HEAD")
    for path in [p for p in one.rglob("*") if p.is_file()]:
        assert path.stat().st_nlink == 1, path  # a hard link would be the same file
    git(one, "config", "user.name", "Someone Else")
    (one / "README.md").write_text("changed\n", encoding="utf-8")
    git(one, "commit", "-q", "-am", "mine")
    third = make_repo(tmp_path / "third")
    for left in (other, third):
        assert git(left, "rev-parse", "HEAD") == was and git(left, "status", "--porcelain") == ""
        assert git(left, "config", "user.name") == "Tiny Person"

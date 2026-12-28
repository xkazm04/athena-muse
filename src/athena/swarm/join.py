"""Putting pieces together, on commits only: nobody's checkout is touched (docs/concepts/swarms, rule 5 and
Chapters). `joins` is what went into the swarm's branch, in its order; every other state is made from it."""

from __future__ import annotations

from collections.abc import Collection, Iterable, Sequence
from pathlib import Path
from typing import TypedDict

from athena.runs.git import Git

#: How much of the lines a corrected test lost and got is kept.
LINES_CHARS = 1500


class Join(TypedDict):
    piece: str
    chapter: str
    before: str  # the branch's commit it was put on
    commit: str  # and the one it made
    out: bool  # tests taken out again, since what they are for did not come


def onto(git: Git, top: Path, head: str, work: str, base: str, message: str) -> str | None:
    """`head` with what `work` changed of `base`, as one commit; None when the two meet in a place."""
    if head == base:
        return work
    tree = git.merged_tree(top, head, work, base)
    return None if tree is None else git.commit_of(top, tree, [head], message)


def upto(git: Git, top: Path, base: str, joins: Sequence[Join], chapters: Collection[str]) -> str | None:
    """`base` with what went in for these chapters and nothing else; None when it does not stand without the
    rest."""
    at, whole = base, True
    for join in joins:
        if join["chapter"] not in chapters:
            whole = False
            continue
        if whole:  # everything so far: the branch itself stood here
            at = join["commit"]
            continue
        tree = git.merged_tree(top, at, join["commit"], join["before"])
        if tree is None:
            return None
        at = git.commit_of(top, tree, [at], "One chapter")
    return at


def without(git: Git, top: Path, head: str, joins: Iterable[Join], piece: str, message: str) -> str | None:
    """`head` with the files a piece brought as they were before it; None when it has nothing of it left. What
    somebody changed in one of them since stays."""
    was: dict[str, tuple[str, str] | None] = {}
    came: dict[str, tuple[str, str] | None] = {}
    for join in joins:
        if join["piece"] != piece:
            continue
        before, after = git.held(top, join["before"]), git.held(top, join["commit"])
        for path in git.paths(top, join["before"], join["commit"]):
            was.setdefault(path, before[path][:2] if path in before else None)
            came[path] = after[path][:2] if path in after else None
    now = git.held(top, head)
    back = {p: was[p] for p in was if (now[p][:2] if p in now else None) == came[p] and was[p] != came[p]}
    return git.commit_of(top, git.tree_with(top, head, back), [head], message) if back else None


def chained(git: Git, top: Path, base: str, states: Sequence[tuple[str, str]]) -> list[str]:
    """Each state, given with its message, as one commit on the one before it: a chapter's branch."""
    out: list[str] = []
    for state, message in states:
        out.append(git.commit_of(top, git.tree(top, state), [out[-1] if out else base], message))
    return out


def lines(git: Git, top: Path, old: str, new: str, files: Collection[str]) -> tuple[str, str]:
    """What a corrected yardstick lost and what it got."""
    gone: list[str] = []
    came: list[str] = []
    for one in git.differing(top, old, new, sorted(files)):
        for _, was, now in git.places(top, old, new, one).parts:
            gone += was
            came += now
    return "\n".join(gone)[:LINES_CHARS], "\n".join(came)[:LINES_CHARS]

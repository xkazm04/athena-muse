"""The line (ADR 0102): the finished runs of a project that wait for the person's signature, each started
from the work before it. A new run starts from all of it, so nothing done is built twice; what the person
declines is taken out from under the runs that stand on it."""

from __future__ import annotations

from collections.abc import Container, Sequence
from dataclasses import dataclass
from pathlib import Path

from athena.runs.git import Git
from athena.runs.store import Run


@dataclass(frozen=True)
class Start:
    """Where a run starts: the commit, the waiting runs whose work is in it, and those it goes without.
    Both lists newest first."""

    at: str
    on: list[Run]
    without: list[Run]


def start(git: Git, top: Path, tip: str, waiting: Sequence[Run], skip: Container[str] = ()) -> Start:
    """The branch's tip with the work of the runs in `waiting`, given newest first, but for those in
    `skip`. The newest is taken first, so of two that do not go together the older is left out."""
    at = tip
    on: list[Run] = []
    without: list[Run] = []
    inside: set[str] = set()
    for run in waiting:
        if run.id in inside:
            on.append(run)
            continue
        head = run.place.get("head", "")
        if not head or git.merged_or_gone(top, head, run.place["base_branch"]) is not False:
            continue  # merged by hand, or its commit is not there any more
        found = None if run.id in skip else git.joined(top, at, head, f"Start from {run.body['branch']}")
        if found is None:
            without.append(run)
            continue
        at = found
        on.append(run)
        inside.update(run.body.get("builds_on", []))
    return Start(at, on, without)


def lifted(git: Git, top: Path, run: Run, at: str, message: str) -> str | None:
    """A commit with what `run` itself changed, made on `at` in the place of the commit it started from.
    None when its changes do not stand there, or nothing of them is left."""
    tree = git.merged_tree(top, at, run.place["head"], run.place["base"])
    if tree is None or tree == git.tree(top, at):
        return None
    return git.commit_of(top, tree, [at], message)

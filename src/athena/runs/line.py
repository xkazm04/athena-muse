"""The line (ADR 0102): the finished runs of a project that wait for the person's signature, each started
from the work before it. A new run starts from all of it, so nothing done is built twice; what the person
declines is taken out from under the runs that stand on it."""

from __future__ import annotations

from collections.abc import Container, Sequence
from dataclasses import dataclass
from pathlib import Path

from athena.contracts import Card
from athena.runs.git import Git
from athena.runs.store import Run


@dataclass(frozen=True)
class Start:
    """Where a run starts: the commit, the branch's tip in it, the waiting runs whose work is in it, and
    those it goes without. Both lists newest first."""

    at: str
    tip: str
    on: list[Run]
    without: list[Run]


def start(git: Git, top: Path, tip: str, waiting: Sequence[Run], skip: Container[str] = ()) -> Start:
    """The branch's tip with the work of the runs in `waiting`, given newest first, but for those in
    `skip`. The newest is taken first, so of two that do not go together the older is left out."""
    found = _merged(git, top, tip, waiting, skip)
    if any(run.id not in skip for run in found.without):
        piled = _piled(git, top, tip, waiting, skip)
        if len(piled.without) < len(found.without):
            return piled
    return found


def _merged(git: Git, top: Path, tip: str, waiting: Sequence[Run], skip: Container[str]) -> Start:
    """`start` by merging the newest, which holds those it stands on, then what is not in it yet."""
    at = tip
    on: list[Run] = []
    without: list[Run] = []
    inside: set[str] = set()
    for run in waiting:
        if run.id in inside:
            on.append(run)
            continue
        if not _waits(git, top, run):
            continue
        head = run.place["head"]
        found = None if run.id in skip else git.joined(top, at, head, f"Start from {run.body['branch']}")
        if found is None:
            if not alone(git, top, run, tip)[1]:  # else the branch has its work by another way
                without.append(run)
            continue
        at = found
        on.append(run)
        inside.update(run.body.get("builds_on", []))
    return Start(at, tip, on, without)


def _piled(git: Git, top: Path, tip: str, waiting: Sequence[Run], skip: Container[str]) -> Start:
    """`start` by making what each run itself changed on those before it, the oldest first. After a rebase
    the branch has the work a run stands on in commits of its own, and a merge of the two would meet the
    same change twice and call it a conflict."""
    at = tip
    on: list[Run] = []
    without: list[Run] = []
    for run in reversed(waiting):
        if not _waits(git, top, run):
            continue
        under = run.body.get("builds_on", [])
        if run.id in skip or any(one.id in under for one in without):
            tree, there = None, alone(git, top, run, tip)[1]
        else:
            tree, there = alone(git, top, run, at)
        if there and at == tip:
            continue  # the branch has its work by another way
        if tree is None:
            without.insert(0, run)
            continue
        on.insert(0, run)
        if not there:
            message = f"Start from {run.body['branch']}"
            at = git.commit_of(top, tree, [at, run.place["head"]], message)
    return Start(at, tip, on, without)


def _waits(git: Git, top: Path, run: Run) -> bool:
    """Whether a run has work that is not merged by hand, and whose commit is still there."""
    head = run.place.get("head", "")
    return bool(head) and git.merged_or_gone(top, head, run.place["base_branch"]) is False


def alone(git: Git, top: Path, run: Run, at: str) -> tuple[str | None, bool]:
    """The tree `at` has with what `run` itself changed made on it, whatever else is on the run's branch;
    None when that does not stand there. And whether `at` holds all of it already: after a rebase or a
    cherry-pick a branch has the changes in a commit of its own."""
    tree = git.merged_tree(top, at, run.place["head"], run.place["base"])
    return tree, tree is not None and tree == git.tree(top, at)


def brings_back(git: Git, top: Path, run: Run, tip: str) -> bool:
    """Whether the branch, now at `tip`, lacks something it held when `run` started: a commit the person
    took back since, or wrote anew. What a rebase only moved is still there."""
    was = run.place.get("tip", tip)
    if was == tip or git.holds(top, tip, was):
        return False
    return not git.has(top, was) or git.merged_tree(top, tip, was) != git.tree(top, tip)


def lifted(git: Git, top: Path, run: Run, at: str, message: str) -> str | None:
    """A commit with what `run` itself changed, made on `at` in the place of the commit it started from.
    None when its changes do not stand there, or nothing of them is left."""
    tree, there = alone(git, top, run, at)
    return None if tree is None or there else git.commit_of(top, tree, [at], message)


def in_turn(waiting: Sequence[Card]) -> list[Card]:
    """Waiting cards as they can be signed: in the order given, but what a merge was built on before it."""
    merges = {card["args"].get("run"): card for card in waiting if card["action"] == "run_merge"}
    out: dict[str, Card] = {}
    for card in waiting:
        under = card["args"].get("builds_on", []) if card["action"] == "run_merge" else []
        for one in [*(merges.get(named["run"]) for named in reversed(under)), card]:
            if one is not None:
                out[one["id"]] = one
    return list(out.values())

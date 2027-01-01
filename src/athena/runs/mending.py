"""What a second reader still holds against finished work is mended without the person (ADR 0239), where they
agreed to it for the project (`Roadmap.mends`) and gave the word that finished work goes in.

`look` queues one goal, before all others, that settles everything held against the newest waiting piece and
what it builds on. Three times at most for the same pieces, tries that failed among them; then it is the
person's. A goal of these that the person drops is not written again. `keep_later` writes what the reader
found and did not call serious as ordinary goals, once the pieces themselves are good to go in."""

from __future__ import annotations

from collections.abc import Sequence
from typing import TYPE_CHECKING

from athena.contracts import Goal, Roadmap
from athena.openwork import store as openwork
from athena.openwork.facts import cut
from athena.openwork.titles import words
from athena.runs import whole
from athena.runs.store import Run, RunTable
from athena.runs.store import kept as work_kept

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.runs.reading import Later

#: How often the same waiting pieces are mended before they are left to the person.
ROUNDS = 3
#: How full a roadmap may be for a goal of hers: the rest is room for the person's own.
GOALS_UP_TO = 180
DONE_WHEN = (
    "Each remark handed over with this goal is settled, with a test that fails without the mend, or is shown "
    "to be no fault."
)


def remarks(line: Sequence[Run], beneath: Sequence[Run]) -> list[str]:
    """What is held against the newest of the waiting pieces (`line`, the newest first) and `beneath` it, as
    far as it was read. Empty when nothing is, or when a reading is still to come."""
    last = line[0]
    if own := last.body.get("objections"):
        older = (whole.kept(run) for run in line[1:])
        as_one = next((had["remarks"] for had in older if had.get("verdict") == "again"), None)
        return [*own, *([as_one] if as_one else [])]
    return [whole.kept(last)["remarks"]] if whole.refused(last, beneath) else []


def rounds(table: RunTable, last: Run, beneath: Sequence[Run]) -> int:
    """How many runs have tried to mend these pieces: all since the oldest of them, whatever they came to."""
    since = min(run.started for run in (*beneath, last))
    return sum("mends" in run.place and run.started >= since for run in table.of_space(last.space_id))


def _root(table: RunTable, run: Run) -> str:
    """The title of the piece that was first to be mended."""
    seen = {run.id}
    while (up := run.place.get("mends")) and up not in seen and (found := table.get(up)) is not None:
        seen.add(up)
        run = found
    return str(run.body["title"])


def settle(daemon: Daemon, table: RunTable, space_id: str) -> bool:
    """Takes back what was queued for a piece that does not wait any more. Whether one did."""
    off = [
        goal["id"]
        for goal in openwork.roadmap(daemon, space_id)["goals"]
        if goal["status"] == "queued"
        and (of := goal.get("mends"))
        and ((run := table.get(of)) is None or run.status != "review")
    ]
    for goal_id in off:
        openwork.set_goal_status(daemon, space_id, goal_id, "dropped")
    return bool(off)


def queue(daemon: Daemon, table: RunTable, last: Run, beneath: Sequence[Run], held: Sequence[str]) -> bool:
    """Queues the goal that mends them, or the one that failed once more. Whether there is news."""
    with daemon.store.tx():
        road = openwork.roadmap(daemon, last.space_id)
        if not road.get("mends") or not road["priorities"]:
            return False
        if (tried := rounds(table, last, beneath)) >= ROUNDS:
            return False
        if any(g.get("mends") and g["status"] in ("queued", "running") for g in road["goals"]):
            return False
        had = next((g for g in road["goals"] if g.get("mends") == last.id), None)
        fresh = table.get(last.id)
        if fresh is None or fresh.status != "review":
            return False
        if had is None:
            # one the person took off the list is a no as well
            if "to_mend" in fresh.place or len(road["goals"]) >= GOALS_UP_TO:
                return False
            openwork.add_goals(daemon, last.space_id, [_goal(table, road, last, tried)], first=True)
        elif had["status"] != "failed":
            return False
        fresh.place["to_mend"] = "\n\n".join(held)
        table.save(fresh)
    if had is not None:
        kept = work_kept(table.of_space(last.space_id)).get(had["id"])
        openwork.set_goal_status(daemon, last.space_id, had["id"], "queued", kept)
    return True


def _goal(table: RunTable, road: Roadmap, last: Run, tried: int) -> Goal:
    again = f", round {tried + 1}" if tried else ""
    title = f"Mend what the second reader holds{again}: {_root(table, last)}"
    made = openwork.new_goal(road["priorities"][0]["id"], cut(title, 110), DONE_WHEN, "queued")
    return {**made, "by_her": True, "mends": last.id}


def told(table: RunTable, goal: Goal) -> str:
    """The remarks a goal of these is to settle; "" for any other, and once its piece is gone."""
    run = table.get(goal.get("mends", ""))
    return run.place.get("to_mend", "") if run is not None else ""


def keep_later(daemon: Daemon, space_id: str, later: Sequence[Later]) -> bool:
    """Writes the faults that hold nothing up as proposed goals of the first priority. Whether any is new."""
    with daemon.store.tx():
        road = openwork.roadmap(daemon, space_id)
        if not road.get("mends") or not road["priorities"]:
            return False
        had = {words(g["title"]) for g in road["goals"]}
        had |= {words(g["title"]) for g in openwork.gone(daemon, space_id)}
        made: list[Goal] = []
        for one in later:
            if words(one.title) in had or len(road["goals"]) + len(made) >= GOALS_UP_TO:
                continue
            had.add(words(one.title))
            goal = openwork.new_goal(road["priorities"][0]["id"], one.title, one.done_when)
            made.append({**goal, "by_her": True})
        if made:
            openwork.add_goals(daemon, space_id, made)
    return bool(made)

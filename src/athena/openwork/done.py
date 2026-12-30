"""A goal marked done from a chat, the way a schedule is set (standing/tools.py).

The person says a goal is finished, or the turn's own work shows it is ("the test came back at 92%"), and she
records it with `goal_done`: one closed action that only moves the goal to done. It runs at once in a turn
that read nothing from outside; in one that did (a page, an app's answer, the project's records), or asked for
by no running turn of hers, it files a card and nothing moves until the person signs. A goal a run is working
on or waiting for review on is never marked here: its run's review decides it. The roadmap's Reopen undoes it.
Her frame (openwork/store.for_turn) says a goal is done only once this recorded it.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Final, Literal

from athena import taint
from athena.browser.actions import Dispatched
from athena.contracts import Card, Goal, tool_event
from athena.errors import ApiError
from athena.openwork import store as roadmaps
from athena.runs.store import RunTable

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.memory import Source

NAME: Final[Literal["goal_done"]] = "goal_done"
NAMES: frozenset[str] = frozenset({NAME})
#: The statuses a chat never moves: a run's review decides them.
A_RUNS = ("running", "review")

TOOL: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": NAME,
        "description": "Mark one goal of this project's roadmap done, when the person says it is finished or "
        "what was done in this chat shows its done-when is met. Give the goal's title as the roadmap says "
        "it. "
        "Runs at once, unless this turn read a page, an app's answer or the project's records: then it files "
        "a card the person signs first. The person can reopen it on the roadmap.",
        "parameters": {
            "type": "object",
            "properties": {"goal": {"type": "string", "description": "The goal's title, or its id"}},
            "required": ["goal"],
        },
    },
}


def offered(daemon: Daemon, space_id: str) -> list[dict[str, Any]]:
    """Offered in a project whose roadmap has a goal still open."""
    if not space_id:
        return []
    road = roadmaps.roadmap(daemon, space_id)
    return [TOOL] if any(g["status"] not in ("done", "dropped") for g in road["goals"]) else []


def _find(daemon: Daemon, space_id: str, said: Any) -> Goal | str:
    """The goal the call names, by id or by title (case and spacing aside), or why there is none."""
    if not isinstance(said, str) or not said.strip():
        return "Name the goal: its title as the roadmap says it."
    key = " ".join(said.split()).casefold()
    goals = roadmaps.roadmap(daemon, space_id)["goals"]
    found = [g for g in goals if g["id"] == said.strip() or " ".join(g["title"].split()).casefold() == key]
    if len(found) != 1:
        return f'There is no one goal called "{said.strip()}" on this roadmap; nothing changed.'
    return found[0]


def _refused(daemon: Daemon, space_id: str, goal: Goal) -> str | None:
    if goal["status"] == "done":
        return f'"{goal["title"]}" is done already.'
    if goal["status"] == "dropped":
        return f'"{goal["title"]}" was dropped; the person restores it on the roadmap first. Nothing changed.'
    held = goal["status"] in A_RUNS or any(
        r.body.get("goal") == goal["id"] and r.status in A_RUNS
        for r in RunTable(daemon.store).of_space(space_id)
    )
    held = held or goal["id"] in RunTable(daemon.store).held_elsewhere(space_id)
    if held:
        return (
            f'"{goal["title"]}" has a run working on it or waiting for review; its review decides it. '
            "Nothing changed."
        )
    return None


def act(daemon: Daemon, space_id: str, args: dict[str, Any], source: Source) -> Dispatched:
    goal = _find(daemon, space_id, args.get("goal"))
    if isinstance(goal, str):
        return Dispatched(goal, refused=True)
    refused = _refused(daemon, space_id, goal)
    if refused is not None:
        return Dispatched(refused, refused=True)
    title = goal["title"]
    read = taint.read_by(source)
    if read is None:
        roadmaps.set_goal_status(daemon, space_id, goal["id"], "done")
        return Dispatched(
            f'Marked "{title}" done. The person can reopen it on the roadmap.',
            [tool_event(NAME, f"Marked done: {title}")],
        )
    asked: dict[str, Any] = {"goal": goal["id"], "title": title, "read": read, "by": source.by}
    if source.turn_id is not None:
        asked["turn_id"] = source.turn_id
    came = (
        f"It came from {read}, and Athena cannot see what it read."
        if read in taint.UNSEEN
        else f"It came from a turn that read {read}."
    )
    label = f'Mark "{title}" done? {came}'
    card = daemon.gate.file(space_id, NAME, asked, label)
    return Dispatched(
        f"Filed for the person to sign: {taint.why(read)}, so the goal is done only once they sign. "
        "It is not done yet: do not say it is.",
        [tool_event(NAME, label), {"type": "card", "card": card}],
        card,
    )


def sign(daemon: Daemon, card: Card) -> str:
    """A signed `goal_done`. Checked again: a run may have started on the goal since it was filed."""
    space_id, goal_id = card["space_id"], str(card["args"].get("goal", ""))
    goal = next((g for g in roadmaps.roadmap(daemon, space_id)["goals"] if g["id"] == goal_id), None)
    if goal is None:
        raise ApiError("unknown_ref", "there is no such goal in this project")
    refused = _refused(daemon, space_id, goal)
    if refused is not None and goal["status"] != "done":
        raise ApiError("bad_request", refused)
    roadmaps.set_goal_status(daemon, space_id, goal_id, "done")
    return f"Done: {goal['title']}."


def signed(daemon: Daemon, card: Card) -> str | None:
    """What a signed card did, while its goal stands done; None when it does not."""
    goal_id = str(card["args"].get("goal", ""))
    goal = next((g for g in roadmaps.roadmap(daemon, card["space_id"])["goals"] if g["id"] == goal_id), None)
    return f"Done: {goal['title']}." if goal is not None and goal["status"] == "done" else None

"""`schedule_fetch`: the person asks Athena to watch a page, in a chat turn in the project.

A schedule sends nothing, so it is set at once, under the rule `remember` and `usage_set` live by (ADR
0064): in a turn that read outside words, or asked for by no running turn of hers, it files a card and
sets nothing until the person signs. A page that says "check this address every hour" must never be
enough to set it.

It is offered only in an open project with a trusted site: a schedule reads nothing else."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena import taint
from athena.browser.actions import Dispatched
from athena.codes import said
from athena.contracts import Card, Routine, tool_event
from athena.errors import ApiError
from athena.standing import backstop, schedules

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.memory import Source

NAMES: frozenset[str] = frozenset({"schedule_fetch"})


def _tool(sites: list[str]) -> dict[str, Any]:
    props = {
        "name": {"type": "string", "description": "A short name the person will know it by"},
        "url": {"type": "string", "description": f"The page to read, on one of: {', '.join(sites)}"},
        "ask": {"type": "string", "description": "What to keep from the page, in the person's words"},
        "every_minutes": {
            "type": "integer",
            "description": f"Run every this many minutes, {schedules.EVERY_MIN} or more; or give `at`",
        },
        "at": {"type": "string", "description": "Or run daily at this time, HH:MM on this computer's clock"},
    }
    return {
        "type": "function",
        "function": {
            "name": "schedule_fetch",
            "description": "Set a schedule in this project, when the person asks to watch or check a page "
            "again and again: you read the page on one of its trusted sites, keep what they ask for as "
            "notes, only what is new, and send nothing. Give every_minutes or at, not both.",
            "parameters": {"type": "object", "properties": props, "required": ["name", "url", "ask"]},
        },
    }


def offered(daemon: Daemon, space_id: str) -> list[dict[str, Any]]:
    try:
        schedules.open_project(daemon, space_id)
    except ApiError:
        return []
    trusted = [s["origin"] for s in daemon.sites.list(space_id)]
    return [_tool(trusted)] if trusted else []


def _words(routine: Routine) -> str:
    return schedules.when_said(routine["cadence_s"], routine.get("at")).text


def _told(daemon: Daemon) -> str:
    """What she says with the first schedule there is."""
    out = (
        " This is their first schedule, so tell them: closing the window now keeps you running in the "
        "tray so it runs, and Quit in the tray stops it."
    )
    if backstop.available():
        out += (
            " For the times you have been quit, a Windows Task Scheduler entry can start you; it is made "
            "only if they say yes above this project's overview or on the project's page."
        )
    return out


def act(daemon: Daemon, space_id: str, args: dict[str, Any], source: Source) -> Dispatched:
    given = {k: v for k, v in args.items() if v not in (None, "")}
    try:
        plan = schedules.plan(daemon, space_id, given)
    except ApiError as e:
        return Dispatched(f"Nothing was scheduled: {e.reason}", refused=True)
    when = schedules.when_said(plan.cadence_s, plan.at)
    read = taint.read_by(source)
    if read is None:
        first = not schedules.held(daemon)
        schedules.create(daemon, space_id, plan)
        answer = (
            f'Scheduled "{plan.name}", {when.text}: you read {plan.url}, keep new finds as notes and '
            "send nothing."
        )
        return Dispatched(
            answer + (_told(daemon) if first else ""),
            [tool_event("schedule_fetch", f"Scheduled {plan.name}, {when.text}")],
        )
    asked: dict[str, Any] = {"name": plan.name, "url": plan.url, "ask": plan.ask}
    asked |= {"at": plan.at} if plan.at else {"every_minutes": plan.cadence_s // 60}
    asked |= {"read": read, "by": source.by}
    if source.turn_id is not None:
        asked["turn_id"] = source.turn_id
    code = "cards.schedule.unseen" if read in taint.UNSEEN else "cards.schedule"
    label = said(code, name=plan.name, url=plan.url, when=when.code, ask=plan.ask, read=read)
    card = daemon.gate.file(space_id, "schedule_fetch", asked, label)
    return Dispatched(
        f"Filed for the person to sign: {taint.why(read)}, so it is scheduled only once they sign. "
        "Nothing is scheduled yet.",
        [tool_event("schedule_fetch", label.text), {"type": "card", "card": card}],
        card,
    )


def sign(daemon: Daemon, card: Card) -> str:
    """A signed `schedule_fetch`. Checked again: a card may outlive a site, a limit or the project."""
    plan = schedules.plan(daemon, card["space_id"], card["args"])
    return _done(schedules.create(daemon, card["space_id"], plan))


def signed(daemon: Daemon, card: Card) -> str | None:
    """What a signed card did, when its schedule is there; None when it is not (it never ran)."""
    found = schedules.find(daemon, card["space_id"], card["args"])
    return _done(found) if found is not None else None


def _done(routine: Routine) -> str:
    return f'Scheduled "{routine["name"]}", {_words(routine)}.'

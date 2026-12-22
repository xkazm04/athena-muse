"""`schedule_fetch`: the person asks Athena to watch a page, in a chat turn in the project.

A schedule sends nothing, so it is set at once, under the rule `remember` and `usage_set` live by (ADR
0064): in a turn that read outside words, or asked for by no running turn of hers, it files a card and
sets nothing until the person signs. A page that says "check this address every hour" must never be
enough to set it.

On a site the project does not trust yet the schedule reads nothing until the person signs for the site
(`trust.py`): a second card in a clean turn, the same card in one that read outside words."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena import taint
from athena.browser import sites
from athena.browser.actions import Dispatched
from athena.codes import said
from athena.contracts import Card, Routine, tool_event
from athena.errors import ApiError
from athena.standing import backstop, schedules

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.memory import Source

NAMES: frozenset[str] = frozenset({"schedule_fetch"})


def _tool(trusted: list[str]) -> dict[str, Any]:
    known = f" This project trusts {', '.join(trusted)}." if trusted else ""
    props = {
        "name": {"type": "string", "description": "A short name the person will know it by"},
        "url": {"type": "string", "description": f"The page to read (http or https).{known}"},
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
            "again and again: you read the page, keep what they ask for as notes, only what is new, and "
            "send nothing. A site this project does not trust yet is read only once they sign for it. Give "
            "every_minutes or at, not both.",
            "parameters": {"type": "object", "properties": props, "required": ["name", "url", "ask"]},
        },
    }


def offered(daemon: Daemon, space_id: str) -> list[dict[str, Any]]:
    try:
        schedules.open_project(daemon, space_id)
    except ApiError:
        return []
    return [_tool([s["origin"] for s in daemon.sites.list(space_id)])]


#: What a turn in the project is told of its schedules. Played on Sonnet (22 Dec 2026): asked how a price
#: compared with the listings its schedule had found, it said it had found none and read nothing.
FRAME = (
    "## Schedules here\n"
    "Each reads a page again and again and keeps what is new as notes from that site: {finds} so far. "
    "record_list (kind note) reads them; read them before you say what was or was not found.\n{rows}"
)


def frame(daemon: Daemon, space_id: str) -> str:
    """The project's schedules and how many finds they kept, for a turn of the person's; "" with none."""
    routines = schedules.of_space(daemon, space_id)
    if not routines:
        return ""
    rows = daemon.store.query(
        "SELECT COUNT(DISTINCT key) AS n FROM records"
        " WHERE space_id = ? AND kind = 'note' AND origin_kind = 'site'",
        (space_id,),
    )
    n = int(rows[0]["n"])
    listed = "\n".join(f"- {r['name']}: {r['url']}, {_words(r)}; keeps {r['ask']}" for r in routines)
    return "\n\n" + FRAME.format(finds=f"{n} note" + ("" if n == 1 else "s"), rows=listed)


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
    host = sites.host_of(plan.origin)
    untrusted = not daemon.sites.trusted(space_id, plan.origin)
    read = taint.read_by(source)
    if read is None:
        first = not schedules.held(daemon)
        return _set(daemon, space_id, plan, when.text, host, _told(daemon) if first else "")
    asked: dict[str, Any] = {"name": plan.name, "url": plan.url, "ask": plan.ask}
    asked |= {"at": plan.at} if plan.at else {"every_minutes": plan.cadence_s // 60}
    asked |= {"trust": plan.origin} if untrusted else {}  # this signature covers the site too
    asked |= {"read": read, "by": source.by}
    if source.turn_id is not None:
        asked["turn_id"] = source.turn_id
    code = "cards.schedule.site" if untrusted else "cards.schedule"
    code += ".unseen" if read in taint.UNSEEN else ""
    values: dict[str, Any] = {"name": plan.name, "url": plan.url, "when": when.code, "ask": plan.ask}
    values |= {"site": host} if untrusted else {}
    card = daemon.gate.file(space_id, "schedule_fetch", asked, label := said(code, read=read, **values))
    return Dispatched(
        f"Filed for the person to sign: {taint.why(read)}, so it is scheduled only once they sign. "
        "Nothing is scheduled yet.",
        [tool_event("schedule_fetch", label.text), {"type": "card", "card": card}],
        card,
    )


def _set(daemon: Daemon, space_id: str, plan: schedules.Plan, when: str, host: str, told: str) -> Dispatched:
    """A clean turn's schedule, set now. Where the site is not trusted, the card that would trust it
    comes with the answer."""
    routine = schedules.create(daemon, space_id, plan)
    lines: list[dict[str, Any]] = [tool_event("schedule_fetch", f"Scheduled {plan.name}, {when}")]
    card = daemon.gate.get(routine["trust_card"]) if "trust_card" in routine else None
    if card is None:
        answer = f'Scheduled "{plan.name}", {when}: you read {plan.url}, keep new finds as notes and '
        answer += "send nothing."
    else:
        answer = f'Added "{plan.name}", {when}, but this project does not trust {host} yet: nothing is '
        answer += (
            "read until the person signs the card that trusts it. Tell them it waits on their signature."
        )
        lines.append({"type": "card", "card": card})
    return Dispatched(answer + told, lines, card)


def sign(daemon: Daemon, card: Card) -> str:
    """A signed `schedule_fetch`. Checked again: a card may outlive a site, a limit or the project. A site
    is trusted by it only when its words said so (`args.trust`)."""
    plan = schedules.plan(daemon, card["space_id"], card["args"])
    named = card["args"].get("trust") == plan.origin
    return _done(schedules.create(daemon, card["space_id"], plan, signed=named))


def signed(daemon: Daemon, card: Card) -> str | None:
    """What a signed card did, when its schedule is there; None when it is not (it never ran)."""
    found = schedules.find(daemon, card["space_id"], card["args"])
    return _done(found) if found is not None else None


def _done(routine: Routine) -> str:
    waits = " It waits on the signature for its site." if "trust" in routine else ""
    return f'Scheduled "{routine["name"]}", {_words(routine)}.{waits}'

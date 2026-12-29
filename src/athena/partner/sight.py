"""How far she sees into the projects from outside them. Level 0: their names. Level 1: a line each. Level 2:
one project's state. All computed by code, none by a model; what is deeper she asks for (`looks`).

A project closed to her is a name at every level, and `closed` is the one place that says which are. What a
person or a model wrote inside a project (a brief, a goal, a fact) stands here on bounded lines of its own, a
longer text quoted line by line, so none of it can read as a heading or an instruction of hers. Nothing here
is from outside: a fact whose turn had read a page or an app is only counted, since it would taint every turn
it stood in (ADR 0064), and a look finds it. The one exception is a fact that always holds there: it stands
whole wherever its project is spoken of (ADR 0137), and one from such a turn holds only because the person
signed those very words to hold."""

from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING, Any

from athena import clock, pending, told
from athena.buildup import decided as decisions
from athena.contracts import NAME_MAX, Focus, PendingCounts, SightClosed, SpaceSummary
from athena.many.tell import GROUP
from athena.memory import CUT, fit
from athena.openwork import store as roadmaps
from athena.receipts import cut
from athena.spaces import PROJECT
from athena.standing import since
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

HEADING = "## Their projects, the last used first"
#: Beside a name, at every level and in every answer: all she is told of why she sees no more of it.
CLOSED_MARK = "(closed to you)"
#: How much of a project's name says which one it is; a whole name may be shorter.
PREFIX_MIN = 3


def closed(daemon: Daemon, space_id: str) -> SightClosed | None:
    """Why this project is closed to the talk outside it; None while it is open. A need, a closed or an
    unknown project is `off`. One read, and the settings only for a project whose engine keeps its words on
    this computer (`Spaces.closed_to_talk`)."""
    rows = daemon.store.query("SELECT * FROM spaces WHERE id = ?", (space_id,))
    if not rows or rows[0]["phase"] == "closed" or rows[0]["life"] == "once":
        return "off"
    return daemon.spaces.closed_to_talk(rows).get(space_id)


def visible(daemon: Daemon) -> list[SpaceSummary]:
    """The open projects by last use, the ones closed to her included: she may know their names. Each has its
    `used`, and `partner_sight` when it is closed to her."""
    projects = [s for s in daemon.spaces.list() if s.get("phase") != "closed"]
    daemon.spaces.stamp_used(projects)
    return sorted(projects, key=lambda s: s["used"], reverse=True)


def any_open(daemon: Daemon) -> bool:
    """Whether there is an open project at all: what her looks and handing over need to be offered."""
    where = f"{PROJECT} AND COALESCE(phase, '') != 'closed'"
    return bool(daemon.store.query(f"SELECT 1 FROM spaces WHERE {where} LIMIT 1"))


def switch(daemon: Daemon, space_id: str, on: Any) -> SpaceSummary:
    """The person opens or closes a project to the talk outside it (SightBody)."""
    return daemon.spaces.set_partner_sight(space_id, on)


def look_chars(daemon: Daemon) -> int:
    """How many characters one look at a project may be."""
    return int(Params(daemon.settings).number("partner_look_chars"))


def name_of(project: SpaceSummary) -> str:
    """A project's name as she reads it, on one line, with the mark of one closed to her."""
    name = cut(project["name"], NAME_MAX)
    return f"{name} {CLOSED_MARK}" if "partner_sight" in project else name


def named(daemon: Daemon, said: Any) -> SpaceSummary | str:
    """The open project she names, by its id, its name (case and spacing aside) or the one name that starts
    so, from `PREFIX_MIN` characters on; or why there is none, naming the ones it could be. The one lookup
    from a name to a project: a caller that may not say more than yes or no asks `marker.project`."""
    if not isinstance(said, str) or not (words := " ".join(said.replace(CLOSED_MARK, "").split())):
        return "Name the project, as the list of their projects says it."
    projects = visible(daemon)
    key = words.casefold()
    names = {p["id"]: " ".join(p["name"].split()).casefold() for p in projects}
    found = [p for p in projects if p["id"] == words] or [p for p in projects if names[p["id"]] == key]
    if not found and len(key) >= PREFIX_MIN:
        found = [p for p in projects if names[p["id"]].startswith(key)]
    if len(found) == 1:
        return found[0]
    if not found:
        return f'There is no open project called "{cut(words, NAME_MAX)}".'
    alike = len({names[p["id"]] for p in found}) < len(found)  # the same name twice: only the id tells
    which = ", ".join(f"{name_of(p)} [{p['id']}]" if alike else name_of(p) for p in found)
    how = "the id in brackets" if alike else "the whole name"
    return f'"{cut(words, NAME_MAX)}" could be any of these: {which}. Ask with {how}.'


def section(daemon: Daemon, before: Focus | None) -> str:
    """The projects in her instructions: names while the person just talks, a line each across projects,
    and the state of the one the talk is about."""
    projects = visible(daemon)
    if not projects:
        return f"{HEADING}\nThere is none yet."
    kind = before["kind"] if before is not None else None
    if kind == "projects":
        shown = projects[: _shown(daemon)]
        rows = [f"- {line}" for line in lines(daemon, shown)]
        if more := len(projects) - len(shown):
            rows.append(f"- and {more} more, used longer ago")
        return "\n".join([HEADING, *rows, *_over(projects)])
    about = before.get("space_id") if before is not None and kind == "project" else None
    found = next((p for p in projects if p["id"] == about), None)
    if found is None:
        return _names(daemon, projects)
    others = [p for p in projects if p["id"] != about]
    if "partner_sight" in found:  # its name stands first among the others', and nothing more of it
        return _names(daemon, [found, *others])
    return "\n\n".join([state(daemon, found), *([_names(daemon, others)] if others else [])])


def _over(projects: list[SpaceSummary]) -> list[str]:
    """Where those she looks after stand was said by a model that read their folders, so it is asked for."""
    if not any("looked" in p for p in projects):
        return []
    return ["all_projects says where each stands and what is next, and what was done there lately."]


def _shown(daemon: Daemon) -> int:
    return int(Params(daemon.settings).number("partner_projects_shown"))


def _names(daemon: Daemon, projects: list[SpaceSummary]) -> str:
    """Level 0: one line of names."""
    shown = projects[: _shown(daemon)]
    more = f" and {len(projects) - len(shown)} more" if len(projects) > len(shown) else ""
    names = ", ".join(name_of(p) for p in shown)
    return (
        f"{HEADING}\n{names}{more}. look_into reads one, search_projects searches them all, "
        "all_projects says how each stands."
    )


# --- level 1 --------------------------------------------------------------------------------------------


def lines(daemon: Daemon, projects: list[SpaceSummary]) -> list[str]:
    """Level 1: each project on one line, from grouped reads whose number does not grow with the projects."""
    now = clock.now()
    waiting = pending.counts_all(daemon, now)
    finds = since.new_finds(daemon)
    goals = next_goals(daemon)
    out: list[str] = []
    for p in projects:
        if "partner_sight" in p:
            out.append(name_of(p))
            continue
        said = [_stands(p)]
        if counts := waiting.get(p["id"]):
            said += _waits(counts)
        if n := finds.get(p["id"]):
            said.append(f"{n} new find{'s' if n != 1 else ''}")
        used = clock.parse_iso(p["used"])
        days = (now - used).days if used is not None else 0
        said.append(f"quiet for {days} day{'s' if days != 1 else ''}" if days > 0 else "used today")
        if goal := goals.get(p["id"]):
            said.append(f'next goal "{goal}"')
        out.append(f"{name_of(p)}: {'; '.join(said)}")
    return out


def _stands(p: SpaceSummary) -> str:
    """How a project stands, from what is in it (ADR 0106)."""
    if p.get("phase") == "delivered":
        return "delivered"
    if p.get("onboarding"):
        return "not set up yet"
    if looked := p.get("looked"):
        return GROUP[looked["group"]]
    if p.get("life") == "open":
        goals = p.get("goals")
        return f"{goals['done']} of {goals['of']} goals done" if goals else "no goals yet"
    return "empty so far" if p.get("empty") else "in use"


def _waits(counts: PendingCounts) -> list[str]:
    """What waits for the person in a project, by what they would do about it."""
    parts = (
        (counts["cards"] + counts["drafts"], "waiting to be signed"),
        (counts["unknown"], "to check: it may have happened"),
        (counts["overdue"], "past due"),
        (counts["days"], "with its day on the page"),
        (counts["routines"], "of its routines not working"),
    )
    return [f"{n} {what}" for n, what in parts if n]


def next_goals(daemon: Daemon) -> dict[str, str]:
    """The first goal still open in each open-ended project, in the person's order; one read for all."""
    out: dict[str, str] = {}
    for row in daemon.store.query("SELECT space_id, body FROM open_projects"):
        body = json.loads(row["body"])
        rank = {p["id"]: n for n, p in enumerate(body.get("priorities", []))}
        goals = [g for g in body.get("goals", []) if g["status"] not in ("done", "dropped")]
        if goals:
            first = min(goals, key=lambda g: rank.get(g["priority"], len(rank)))
            out[row["space_id"]] = cut(first["title"], roadmaps.TITLE_MAX)
    return out


# --- level 2 --------------------------------------------------------------------------------------------


def clipped(text: str, room: int, end: str = "") -> str:
    """`text` in at most `room` characters, cut at a word and saying so; `end`, the mark that closes it,
    stands after the cut too."""
    if len(text) <= room:
        return text
    return fit([text.removesuffix(end)], room - len(end), CUT)[0] + end


def state(daemon: Daemon, project: SpaceSummary) -> str:
    """Level 2: one open project as it stands, in at most `partner_look_chars` characters. A part that is long
    gives way to the short ones (`memory.fit`), so a huge brief never hides what waits."""
    space_id = project["id"]
    head = f"## {lines(daemon, [project])[0]}"
    parts: list[str] = []
    if brief := project["brief"].strip():
        parts.append("### Its brief\n" + "\n".join(f"> {line}" for line in brief.splitlines()))
    if decided := decisions.for_turn(daemon, space_id):
        parts.append(decided)
    if plan := _plan(daemon, space_id):
        parts.append(plan)
    if kept := _kept(daemon, space_id):
        parts.append(kept)
    cards = told.cards(daemon, space_id, _since(daemon))
    if cards:  # last, so its closing mark is put back after whatever the cut left of it
        parts.append(cards.replace("## Cards in this project", "### Cards there", 1).removesuffix(CLOSING))
    if standing := _standing(daemon, project):  # whole, whatever the room: none of it is ever left out
        head = f"{head}\n\n{standing}"
    room = look_chars(daemon) - len(head) - 2 * len(parts) - (len(CLOSING) if cards else 0)
    return "\n\n".join([head, *fit(parts, max(0, room), CUT)]) + (CLOSING if cards else "")


#: How `told.cards` closes the titles it lists.
CLOSING = "\n>>>"


def _standing(daemon: Daemon, project: SpaceSummary) -> str:
    """What always holds in that project of its own; core's stands in her instructions already."""
    rows = daemon.memory.standing(project["id"], core=False)
    if not rows:
        return ""
    name = cut(project["name"], NAME_MAX)
    head = f"### What always holds in {name}\nKeep to it in all you say or do about it."
    return "\n".join([head, *daemon.memory.whole(rows)])


#: So many projects named in one message bring what always holds there.
NAMED_MAX = 3


def standing_named(daemon: Daemon, before: Focus | None, text: str) -> str:
    """What always holds in the open projects this message names, by their whole names, before she has said
    what it is about. The project the talk is about already says it (`state`)."""
    words = " ".join(text.split()).casefold()
    about = before.get("space_id") if before is not None and before["kind"] == "project" else None
    named = [
        p
        for p in visible(daemon)
        if "partner_sight" not in p
        and p["id"] != about
        and len(name := " ".join(p["name"].split()).casefold()) >= PREFIX_MIN
        and re.search(rf"(?<!\w){re.escape(name)}(?!\w)", words)
    ]
    return "\n\n".join(said for p in named[:NAMED_MAX] if (said := _standing(daemon, p)))


def _plan(daemon: Daemon, space_id: str) -> str:
    """The roadmap as a chat in the project reads it, without what it says about working it there."""
    plan = roadmaps.for_turn(daemon, space_id)
    if plan is None:
        return ""
    lines = [line for line in plan.splitlines() if line[:1].isdigit() or line.startswith("   - ")]
    return "\n".join(["### Its roadmap (the person's order: first is most important)", *lines])


def _kept(daemon: Daemon, space_id: str) -> str:
    """The facts kept there, a line each; those from a turn that read something from outside are counted."""
    outside = [
        r["id"]
        for r in daemon.store.query(
            "SELECT id FROM memory WHERE space_id = ? AND kind = 'fact' AND read IS NOT NULL"
            " AND always IS NULL",
            (space_id,),
        )
    ]
    always = [r["id"] for r in daemon.memory.standing(space_id, core=False)]
    rows = daemon.memory.kept(space_id, skip=[*outside, *always])
    lines = [f"- {r['line']} (kept {r.get('edited', r['created'])[:10]})" for r in rows]
    if n := len(outside):
        lines.append(
            f"- and {n} from a turn that read outside words: look_into its memory finds what you ask for"
        )
    return "\n".join(["### Kept there", *lines]) if lines else ""


def _since(daemon: Daemon) -> str:
    """From when a decided card is still told: the oldest message her history here can hold, since until then
    her own earlier words may still say that it waits."""
    turns = int(Params(daemon.settings).number("partner_history_turns"))
    rows = daemon.store.query(
        "SELECT MIN(created) AS at FROM"
        " (SELECT created FROM turns WHERE space_id = '' ORDER BY rowid DESC LIMIT ?)",
        (turns,),
    )
    return rows[0]["at"] or clock.now_iso()

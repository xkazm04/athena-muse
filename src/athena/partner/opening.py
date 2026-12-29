"""The day's opening: once a day, when the person comes to Home, where the projects stand and what she would
take up first. Computed by code: it costs nothing and says only what is on record."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import TYPE_CHECKING

from athena import called, clock, pending
from athena.codes import said
from athena.contracts import NudgeWhy, OpeningAnswer, OpeningLine, OpeningPart, PhraseValue, SpaceSummary
from athena.partner import day, sight
from athena.standing import since
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

LINES_MAX = 6  # the last one, where she would start, included
#: Two openings are never closer than this. It only settles a visit just before a day begins and one just
#: after; when a day begins is the person's own setting (partner_quiet_to).
APART = timedelta(hours=4)
#: The lines a nudge could repeat, by what it would say.
TOLD: dict[str, NudgeWhy] = {
    "partner.opening.waiting": "waiting",
    "partner.opening.day": "day",
    "partner.opening.silent": "silent",
}


def said_today(daemon: Daemon) -> bool:
    today = day.hours(Params(daemon.settings)).day(day.now())
    return bool(day.read(daemon)["days"].get(today, {}).get("opened"))


def open_day(daemon: Daemon) -> OpeningAnswer:
    """The opening as a turn of hers, on the first call of the person's day; nothing on any later one, with
    check-ins off, or while there is no project. A day that begins less than APART after an opening is
    opened without a word: that one stands for it too, with what it told."""
    if daemon.store.read_only or daemon.settings.manner()["checkins"] == "off" or said_today(daemon):
        return {}
    projects = sight.visible(daemon)
    if not projects:
        return {}
    lines = _lines(daemon, projects)
    part: OpeningPart = {"kind": "opening", "lines": lines, "at_ms": 0}
    today = day.hours(Params(daemon.settings)).day(day.now())
    with daemon.store.tx():  # of two calls at once, the second finds the first one's opening here
        now = clock.now()
        if (last := _lately(daemon, now)) is not None:
            day.mark(daemon, today, {"opened": True, "said": last["said"], "named": last.get("named", {})})
            return {}
        named = {x["space_id"]: TOLD[x["line_code"]["code"]] for x in lines if x["line_code"]["code"] in TOLD}
        at = clock.iso(now)
        day.mark(daemon, today, {"opened": True, "said": at, "named": named}, at=at)
        text = "\n".join(line["line"] for line in lines)
        return {"turn": daemon.conversation.append("", "athena", text, parts=[part])}


def _lately(daemon: Daemon, now: datetime) -> day.Day | None:
    """The day whose opening was said less than APART from now, a clock set back included."""
    for kept in day.read(daemon)["days"].values():
        said_at = clock.parse_iso(kept.get("said", ""))
        if said_at is not None and abs(now - said_at) < APART:
            return kept
    return None


def used(project: SpaceSummary) -> str:
    return project.get("used", project["updated"])


def silent_days(project: SpaceSummary) -> int:
    """Whole days since the project was last used."""
    when = clock.parse_iso(used(project))
    return (clock.now() - when).days if when is not None else 0


def silent(daemon: Daemon, projects: list[SpaceSummary]) -> list[SpaceSummary]:
    """The active projects open to her that nobody used for partner_silent_days, the longest first."""
    limit = Params(daemon.settings).number("partner_silent_days")
    gone = [p for p in projects if "phase" not in p and silent_days(p) >= limit]
    return sorted((p for p in gone if sight.closed(daemon, p["id"]) is None), key=used)


def _lines(daemon: Daemon, projects: list[SpaceSummary]) -> list[OpeningLine]:
    projects = sorted(projects, key=used, reverse=True)
    of = {p["id"]: p for p in projects}
    counts = pending.counts_all(daemon, clock.now())
    signs = {i: c["cards"] + c["drafts"] for i, c in counts.items() if i in of}
    out: dict[str, OpeningLine] = {}  # by project: one line each

    def add(space_id: str, code: str, **values: PhraseValue) -> None:
        if space_id not in out and len(out) < LINES_MAX - 1:
            words = said(code, name=of[space_id]["name"], **values)
            out[space_id] = {"line": words.text, "line_code": words.code, "space_id": space_id}

    for p in sorted(projects, key=lambda p: -signs.get(p["id"], 0)):
        if n := signs.get(p["id"], 0):
            add(p["id"], "partner.opening.waiting", n=n)
    # A project closed to her is told by what waits there alone.
    seen = [p for p in projects if sight.closed(daemon, p["id"]) is None]
    calls = called.lines(daemon, clock.now())
    today = {line.space_id for line in calls if line.when == "today" and not line.things[0].hers}
    for p in seen:
        if p["id"] in today:
            add(p["id"], "partner.opening.day")
    finds = since.new_finds(daemon)
    for p in sorted(seen, key=lambda p: -finds.get(p["id"], 0)):
        if n := finds.get(p["id"], 0):
            add(p["id"], "partner.opening.finds", n=n)
    if quiet := next((p for p in silent(daemon, projects) if p["id"] not in out), None):
        add(quiet["id"], "partner.opening.silent", n=silent_days(quiet))
    if seen and (goal := sight.next_goals(daemon).get(seen[0]["id"])):
        add(seen[0]["id"], "partner.opening.goal", goal=goal)

    lines = list(out.values())
    if not lines and not any(c["total"] for i, c in counts.items() if i in of or i == ""):
        calm = said("partner.opening.calm")
        return [{"line": calm.text, "line_code": calm.code}]
    # Something else may wait (a late promise, a check that fails): there is no line for it, and the day
    # is not calm, so she says where she would start.
    most = max(projects, key=lambda p: counts[p["id"]]["total"] if p["id"] in counts else 0)
    first = lines[0]["space_id"] if lines else most["id"]
    start = said("partner.opening.first", name=of[first]["name"])
    return [*lines, {"line": start.text, "line_code": start.code, "space_id": first}]

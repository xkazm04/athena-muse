"""What changed in a project since the person last looked (LIFECYCLE.md, 5): what a schedule or a
routine found, what its runs came to, and the dates that have come due, newest first.

Looking is the person's own act: `seen` moves the mark, and nothing else does. It moves to what was
shown (`until`, the `at` of the answer on screen), never back and never past now."""

from __future__ import annotations

import json
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from athena import clock
from athena.codes import Said, said
from athena.contracts import RECORDS_PAGE_MAX, ChangeItem, RecordKind, SeenAnswer, SinceAnswer
from athena.errors import ApiError
from athena.records.kinds import instant
from athena.report.compute import due_by
from athena.routines import marks
from athena.routines.marks import digest_of
from athena.store import readable
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

#: The outcomes of a run that did some of its work.
WORKED = ("ran", "partial", "failed")
#: Skips that only the person can end, and how they are said; any other skip changes nothing worth saying.
SKIPPED = {
    reason: f"standing.since.{reason}"
    for reason in ("signed_out", "no_browser", "no_engine", "budget_reached")
}
#: The kinds that name a time that can come; no other is read to look for one.
DATED: tuple[RecordKind, ...] = ("request", "commitment", "event")


def _row(daemon: Daemon, space_id: str) -> Any:
    rows = daemon.store.query("SELECT seen_at, created FROM spaces WHERE id = ?", (space_id,))
    if not space_id or not rows:
        raise ApiError("unknown_ref", "no such project")
    return rows[0]


def _shown(until: Any) -> str:
    """The mark for a look at what was read at `until`: the second before it, because stamps are whole
    seconds and a change made later in that second must come back. Never past now."""
    read = clock.parse_iso(until) if isinstance(until, str) else None
    if read is None:
        raise ApiError("bad_request", "until is a time, as the answer's `at` gives it")
    return clock.iso(min(read, clock.now()) - timedelta(seconds=1))


def seen(daemon: Daemon, space_id: str, until: Any = None) -> SeenAnswer:
    """The person looked, at what was read at `until` (omitted: now); answers when they looked before."""
    row = _row(daemon, space_id)
    before = row["seen_at"]
    mark = clock.now_iso() if until is None else _shown(until)
    if mark > (before or row["created"]):
        counted = new_finds(daemon, space_id)
        daemon.store.run("UPDATE spaces SET seen_at = ? WHERE id = ?", (mark, space_id))
        if counted != new_finds(daemon, space_id):  # its row on Home follows
            daemon.events.publish({"type": "space_changed", "space_id": space_id})
    return {"since": before} if before else {}


def _change(at: str, kind: str, title: str, words: Said | None = None) -> ChangeItem:
    out: ChangeItem = {"at": at, "kind": kind, "title": title}
    if words is not None:
        out["code"] = words.code
    return out


def _title(body: dict[str, Any], key: str) -> str:
    for field in ("title", "what", "name"):
        if body.get(field):
            return str(body[field])
    if body.get("metric"):
        return f"{body['metric']} {body.get('value', '')}".strip()
    return key


def _finds(daemon: Daemon, space_id: str, mark: str) -> list[ChangeItem]:
    """Records a routine first kept after `mark`; a later revision of one is not a new find, and what was
    there at a schedule's first look is told as its starting point instead."""
    there = marks.stamps(daemon, space_id)
    rows = daemon.store.query(
        "SELECT id, kind, key, body, created FROM records WHERE space_id = ? AND rev = 1 AND by = 'routine'"
        " AND created > ? ORDER BY created DESC, rowid DESC LIMIT ?",
        (space_id, mark, RECORDS_PAGE_MAX),
    )
    return [
        _change(r["created"], r["kind"], _title(json.loads(r["body"]), r["key"]))
        for r in rows
        if digest_of("start", r["id"]) not in there
    ]


def _changed(daemon: Daemon, space_id: str, mark: str) -> list[ChangeItem]:
    """Finds whose figure a schedule saw change after `mark`: was and now."""
    rows = daemon.store.query(
        "SELECT kind, key, body, created FROM records WHERE space_id = ? AND kind = 'note' AND rev > 1"
        " AND by = 'routine' AND created > ? AND json_extract(body, '$.figure_was') IS NOT NULL"
        " ORDER BY created DESC, rowid DESC LIMIT ?",
        (space_id, mark, RECORDS_PAGE_MAX),
    )
    out: list[ChangeItem] = []
    for r in rows:
        body = json.loads(r["body"])
        words = said("standing.since.changed", was=str(body["figure_was"]), now=str(body["figure"]))
        out.append(_change(r["created"], r["kind"], _title(body, r["key"]), words))
    return out


def _why(run: dict[str, Any]) -> str:
    """The code of a run that did not run whole."""
    if run.get("unread"):
        return "standing.since.unread"
    if run.get("moved"):
        return "standing.since.moved"
    return SKIPPED.get(run.get("reason", "")) or f"standing.since.{run['outcome']}"


def _blind_of(daemon: Daemon, routine_id: str, name: str) -> list[ChangeItem]:
    """The line for a schedule that may have stopped working: said while the newest run that listed its
    page says so, however long ago it last found something."""
    found = daemon.routines.recent(routine_id, 1, looked=True)
    if not found:
        return []
    newest = found[0]
    code = newest.get("note_code") or {}
    parts = code.get("values", {}).get("sentences", [code])
    for part in parts:
        if part.get("code") == "routines.fetch.blind":
            words = said("standing.since.blind", n=part["values"]["n"])
            return [_change(newest.get("ended") or newest["started"], "run", name, words)]
    return []


def _new(run: dict[str, Any]) -> int:
    """What a finished run found that was not known: all it kept, for a kind that does not count apart; what
    was there at a schedule's first look is its starting point."""
    return int(run.get("new", 0 if run.get("start") else run["kept"]))


def _said_of(name: str, mine: list[dict[str, Any]]) -> list[ChangeItem]:
    """What one routine's runs since the mark come to: how it stands now when that needs saying, and
    what it found while it worked, however it stands."""
    worked = [r for r in mine if r["outcome"] in WORKED]
    telling = [r for r in mine if r["outcome"] in WORKED or r.get("reason", "") in SKIPPED]
    if not telling:
        return []
    last = telling[-1]
    new = sum(_new(r) for r in worked)
    out: list[ChangeItem] = [
        _change(r.get("ended") or r["started"], "run", name, said("standing.since.start", n=r["found"]))
        for r in worked
        if r.get("start")
    ]
    if last["outcome"] != "ran":
        out.append(_change(last.get("ended") or last["started"], "run", name, said(_why(last))))
    if new:  # a run that looked and found nothing changed nothing
        at = worked[-1].get("ended") or worked[-1]["started"]
        out.append(_change(at, "run", name, said("standing.since.ran", n=len(worked), new=new)))
    return out


def _runs(daemon: Daemon, space_id: str, mark: str) -> list[ChangeItem]:
    """The lines of each routine for the runs that ended after `mark`, however many there were."""
    names = {
        r["id"]: r["name"]
        for r in daemon.store.query("SELECT id, name FROM routines WHERE space_id = ?", (space_id,))
    }
    runs: dict[str, list[dict[str, Any]]] = {}
    for r in daemon.store.query(
        "SELECT body FROM routine_runs WHERE space_id = ? AND COALESCE(ended, started) > ?"
        " ORDER BY started, rowid",
        (space_id, mark),
    ):
        run = json.loads(r["body"])
        runs.setdefault(run["routine_id"], []).append(run)
    out: list[ChangeItem] = []
    for routine_id, mine in runs.items():
        name = names.get(routine_id)
        if name is None:
            continue
        out.extend(_said_of(name, mine))
        out.extend(_blind_of(daemon, routine_id, name))
    return out


def _came_due(daemon: Daemon, space_id: str, after: datetime, now: datetime) -> list[ChangeItem]:
    """Open requests and promises whose due time passed, and events that started, in (after, now]."""
    out: list[ChangeItem] = []
    for record in [r for kind in DATED for r in daemon.records.every(space_id, kind)]:
        kind, body = record["kind"], record["body"]
        when: datetime | None = None
        if kind in ("request", "commitment") and body.get("status") == "open" and body.get("due"):
            when = due_by(str(body["due"]))
        elif kind == "event" and body.get("status") != "cancelled":
            when = instant(str(body.get("starts_at", "")))
        if when is not None and after < when <= now:
            words = said(f"standing.since.{kind}")
            out.append(_change(clock.iso(when), "due", _title(body, record["key"]), words))
    return out


@dataclass(frozen=True)
class Found:
    """New finds and changed figures told as one: whose they are, how many, and when the newest came."""

    space_id: str
    name: str  # the routine's; "" for a whole project
    n: int
    at: str
    newest: str = ""  # what was found last, by its own name; "" where nothing says it


def unseen(daemon: Daemon, space_id: str | None = None) -> list[Found]:
    """New finds and changed figures since each project was last looked at, in one read for every project or
    one; a project with none is not in it."""
    where, params = ("WHERE s.id = ?", (space_id,)) if space_id is not None else ("", ())
    news = "COALESCE(json_extract(r.body, '$.new'), 0) + COALESCE(json_extract(r.body, '$.changed'), 0)"
    rows = daemon.store.query(
        "SELECT space_id, SUM(news) AS n, MAX(CASE WHEN news > 0 THEN at END) AS at FROM"
        " (SELECT s.id AS space_id, COALESCE(r.ended, r.started) AS at,"
        f" CASE WHEN json_valid(r.body) THEN {news} ELSE 0 END AS news"
        " FROM routine_runs r JOIN spaces s ON s.id = r.space_id"
        f" AND COALESCE(r.ended, r.started) > COALESCE(s.seen_at, s.created) {where}) GROUP BY space_id",
        params,
    )
    return [Found(r["space_id"], "", int(r["n"]), r["at"]) for r in rows if r["n"]]


def new_finds(daemon: Daemon, space_id: str | None = None) -> dict[str, int]:
    """How many each project has of them (`unseen`); a project with none is not in it."""
    return {found.space_id: found.n for found in unseen(daemon, space_id)}


def found_since(daemon: Daemon, since: str) -> list[Found]:
    """What each routine found or saw change in its runs that ended at `since` or after it, seen by the person
    or not, in one read for every project; one that found nothing is not in it. A run that cannot be read is
    left out and logged."""
    rows = daemon.store.query(
        "SELECT r.routine_id, t.space_id, t.name, COALESCE(r.ended, r.started) AS at, r.body"
        " FROM routine_runs r JOIN routines t ON t.id = r.routine_id"
        f" WHERE COALESCE(r.ended, r.started) >= ? AND r.outcome IN ({', '.join('?' * len(WORKED))})",
        (since, *WORKED),
    )

    def read(r: Any) -> tuple[str, Found] | None:
        run = json.loads(r["body"])
        n = _new(run) + int(run.get("changed", 0))
        found = Found(r["space_id"], r["name"], n, r["at"], str(run.get("newest", "")))
        return (r["routine_id"], found) if n else None

    out: dict[str, Found] = {}
    for routine_id, found in readable("what a routine found", rows, read):
        was = out.get(routine_id)
        if was is not None:
            last = found if found.at >= was.at else was
            found = replace(last, n=found.n + was.n)
        out[routine_id] = found
    return list(out.values())


def since(daemon: Daemon, space_id: str) -> SinceAnswer:
    row = _row(daemon, space_id)
    read = clock.now_iso()
    mark = row["seen_at"] or row["created"]
    after = clock.parse_iso(mark) or clock.now()
    changes = [
        *_finds(daemon, space_id, mark),
        *_changed(daemon, space_id, mark),
        *_runs(daemon, space_id, mark),
        *_came_due(daemon, space_id, after, clock.now()),
    ]
    changes.sort(key=lambda c: c["at"], reverse=True)
    out: SinceAnswer = {
        "at": read,
        "changes": changes[:RECORDS_PAGE_MAX],
        "lines": int(Params(daemon.settings).number("since_lines")),
    }
    if row["seen_at"]:
        out["since"] = row["seen_at"]
    return out

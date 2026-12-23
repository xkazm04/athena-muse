"""What changed in a project since the person last looked (LIFECYCLE.md, 5): what a schedule or a
routine found, what its runs came to, and the dates that have come due, newest first.

Looking is the person's own act: `seen` moves the mark, and nothing else does."""

from __future__ import annotations

import json
from datetime import datetime
from typing import TYPE_CHECKING, Any

from athena import clock
from athena.codes import Said, said
from athena.contracts import RECORDS_PAGE_MAX, ChangeItem, SeenAnswer, SinceAnswer
from athena.errors import ApiError
from athena.records.kinds import instant
from athena.report.compute import due_by
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

#: The outcomes of a run that did some of its work.
WORKED = ("ran", "partial", "failed")
#: Skips that need the person, and how they are said; any other skip changes nothing worth saying.
SKIPPED = {"signed_out": "standing.since.signed_out", "no_browser": "standing.since.no_browser"}


def _row(daemon: Daemon, space_id: str) -> Any:
    rows = daemon.store.query("SELECT seen_at, created FROM spaces WHERE id = ?", (space_id,))
    if not space_id or not rows:
        raise ApiError("unknown_ref", "no such project")
    return rows[0]


def seen(daemon: Daemon, space_id: str) -> SeenAnswer:
    """The person looked now; answers when they looked before."""
    before = _row(daemon, space_id)["seen_at"]
    daemon.store.run("UPDATE spaces SET seen_at = ? WHERE id = ?", (clock.now_iso(), space_id))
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
    """Records a routine first kept after `mark`; a later revision of one is not a new find."""
    rows = daemon.store.query(
        "SELECT kind, key, body, created FROM records WHERE space_id = ? AND rev = 1 AND by = 'routine'"
        " AND created > ? ORDER BY created DESC, rowid DESC LIMIT ?",
        (space_id, mark, RECORDS_PAGE_MAX),
    )
    return [_change(r["created"], r["kind"], _title(json.loads(r["body"]), r["key"])) for r in rows]


def _runs(daemon: Daemon, space_id: str, mark: str) -> list[ChangeItem]:
    """One line per routine for the runs that ended after `mark`, however many there were."""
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
        worked = [r for r in mine if r["outcome"] in WORKED]
        last = worked[-1] if worked else mine[-1]
        if not worked:
            code = SKIPPED.get(last.get("reason", ""))
            if code is None:
                continue
            words = said(code)
        elif last["outcome"] == "ran":
            new = sum(r["kept"] for r in worked)
            if not new:  # it looked and found nothing: nothing changed
                continue
            words = said("standing.since.ran", n=len(worked), new=new)
        else:
            words = said(f"standing.since.{last['outcome']}")
        out.append(_change(last.get("ended") or last["started"], "run", name, words))
    return out


def _came_due(daemon: Daemon, space_id: str, after: datetime, now: datetime) -> list[ChangeItem]:
    """Open requests and promises whose due time passed, and events that started, in (after, now]."""
    out: list[ChangeItem] = []
    for record in daemon.records.every(space_id):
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


def since(daemon: Daemon, space_id: str) -> SinceAnswer:
    row = _row(daemon, space_id)
    read = clock.now_iso()
    mark = row["seen_at"] or row["created"]
    after = clock.parse_iso(mark) or clock.now()
    changes = [
        *_finds(daemon, space_id, mark),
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

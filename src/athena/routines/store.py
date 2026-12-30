"""The routines and routine_runs tables (business Phase 2), and the host's in-process claims.

A routine's `last_run`, `last_success` and `next_at` are computed on read. History is keyed on
completions: the next run is due a cadence after the last run that did its work (ran, partial or
failed), never after a skip and never after an in-progress marker (a run is written once, when it
ends). `last_success` is the newest run whose outcome is `ran` (a partial, a skip or a failure is not
a success), so a routine failing quietly shows how long ago it last worked. Each routine keeps its
newest RUNS_KEPT runs, and its newest success and newest completed run however old; older ones are
pruned on write. Both tables are erased with the space.
"""

from __future__ import annotations

import json
import os
import threading
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any, cast
from urllib.parse import urlsplit

from athena import clock, wake
from athena.clock import mint, now_iso
from athena.codes import sentences_of
from athena.contracts import (
    CADENCE_MIN_S,
    ROUTINE_CEILING_CENTS,
    RUNS_KEPT,
    AppEvent,
    FindsNotice,
    RecordKind,
    Routine,
    RoutineBody,
    RoutineKind,
    RoutineRun,
    SkipReason,
)
from athena.errors import ApiError
from athena.settings import Settings
from athena.store import Store, readable
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.events import Events

ROUTINE_PREFIX = "rtn_"
RUN_PREFIX = "run_"
TWIN_PREFIX = "twin:"
URL_MAX = 500
#: The kinds a project must keep for each default routine.
NEEDS: dict[RoutineKind, tuple[RecordKind, ...]] = {
    "watch": ("creator", "track"),
    "inbox": ("thread",),
    "stats": ("stat",),
    "outreach": ("agreement", "thread"),
}
#: And one of these. Many projects keep readings; only a channel, which follows creators or keeps their
#: songs, has an analytics page to read them from (ADR NEXT-ac).
ANY_OF: dict[RoutineKind, tuple[RecordKind, ...]] = {"stats": ("creator", "track")}
#: Outcomes that are a completion: the cadence counts from them.
COMPLETED = ("ran", "partial", "failed")
SUCCESS = "ran"  # the outcome of a run that did all it set out to
TWIN_POLL_ENV = "ATHENA_TWIN_POLL"
#: The skips only the person can end. A run skipped for one of these is waiting for them.
BLOCKING: tuple[SkipReason, ...] = ("signed_out", "no_browser", "no_engine", "budget_reached")
#: Skips that say nothing of the routine: what was true before them still is. `plan_low` ends by itself.
PASSING: tuple[SkipReason, ...] = ("running", "live_turn", "paused", "plan_low")
#: Those of them that are over in a moment: the routine runs as soon as they are.
MOMENTARY: tuple[SkipReason, ...] = ("running", "live_turn", "paused")
#: The routines that read one page, and cannot run before it is set.
NEEDS_PAGE: tuple[RoutineKind, ...] = ("inbox", "stats", "fetch")


def _newest(column: str, which: str) -> str:
    """The newest run of a routine `r` that is `which`, one column of it."""
    return (
        f"(SELECT {column} FROM routine_runs x WHERE x.routine_id = r.id AND {which}"
        " ORDER BY x.started DESC, x.rowid DESC LIMIT 1)"
    )


def _not_skipped_for(reasons: tuple[SkipReason, ...]) -> str:
    """A run that did not pass the routine by for one of `reasons`; a skip whose row does not read did."""
    listed = ", ".join(f"'{reason}'" for reason in reasons)
    reason = "CASE WHEN json_valid(x.body) THEN json_extract(x.body, '$.reason') END"
    return f"(x.outcome != 'skipped' OR {reason} NOT IN ({listed}))"


_COMPLETED = "x.outcome IN ('ran', 'partial', 'failed')"
#: Per routine, its newest completed run and its newest run that says something of it.
STANDING = (
    f"SELECT r.id, r.space_id, r.state, r.url, {_newest('x.body', _COMPLETED)} AS completed,"
    f" {_newest('x.body', _not_skipped_for(PASSING))} AS told"
    " FROM routines r LEFT JOIN spaces s ON s.id = r.space_id WHERE {where}"
)
#: Every routine that is on in a project that is not closed, with its newest completed run and whether it was
#: passed over since, for what does not end in a moment.
COMING = (
    f"SELECT r.*, {_newest('x.body', _COMPLETED)} AS completed,"
    f" {_newest("x.outcome = 'skipped'", _not_skipped_for(MOMENTARY))} AS passed_over"
    " FROM routines r JOIN spaces s ON s.id = r.space_id"
    " WHERE r.state = 'on' AND r.space_id != '' AND COALESCE(s.phase, '') != 'closed'"
)
#: The routines whose waiting card would trust the address their page moved to.
ASKED = (
    "SELECT CASE WHEN json_valid(args) THEN json_extract(args, '$.routine') END AS routine FROM cards"
    " WHERE action = 'site_trust' AND state = 'waiting'"
)
#: The routines whose newest completed run failed and ended at a time or after it.
FAILED = (
    "SELECT r.id, r.space_id, r.name, COALESCE(n.ended, n.started) AS at FROM routines r"
    f" JOIN routine_runs n ON n.rowid = {_newest('x.rowid', _COMPLETED)}"
    " WHERE n.outcome = 'failed' AND COALESCE(n.ended, n.started) >= ?"
)


def twin_cadence() -> int | None:
    """The twin routines' cadence `ATHENA_TWIN_POLL` sets (a whole number of seconds), else None."""
    raw = os.environ.get(TWIN_POLL_ENV, "").strip()
    try:
        seconds = int(raw)
    except ValueError:
        return None
    return seconds if seconds > 0 else None


def _parse(at: str) -> datetime:
    return datetime.fromisoformat(at.replace("Z", "+00:00"))


def _iso(at: datetime) -> str:
    return at.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


@dataclass(frozen=True)
class Standing:
    """What the person may have to act on in one routine (ADR NEXT-t)."""

    routine_id: str
    space_id: str
    on: bool
    failed: RoutineRun | None  # its newest completed run, when that one failed: it stays until one works
    blocked: RoutineRun | None  # the skip only the person can end, while no later run got past it


@dataclass(frozen=True)
class Marked:
    """One routine and a time of it: when it runs next, when its last run failed, since when it runs."""

    routine_id: str
    space_id: str
    name: str
    at: datetime


#: What a run keeps in its row for the daemon alone, never on the wire: `unread`, nothing of its page
#: was read; `again`, it was already the one more try for such a miss; `looked`, its page's items were
#: listed; `moved`, the address the schedule had when its page was found to have moved; `changed`, the
#: finds whose figure it saw change; `new`, the finds it kept that are news; `newest`, the name of the
#: first of these, one that is new before one that changed; `start`, it was the schedule's first look, so
#: what it kept was there already; `asked`, somebody asked for it at that moment (Run now), no cadence.
KEPT = ("unread", "again", "looked", "moved", "changed", "new", "newest", "start", "asked")


def forget_kept(run: RoutineRun) -> None:
    """Takes what only the daemon reads off a run."""
    for name in KEPT:
        cast("dict[str, Any]", run).pop(name, None)


def _run(r: Any, column: str = "body") -> RoutineRun:
    run = cast("RoutineRun", json.loads(r[column]))
    forget_kept(run)
    if "note" in run and (code := sentences_of(run["note"])) is not None:
        run["note_code"] = code  # its sentences in the reader's language; a kind's own note reads as written
    return run


def next_daily(after: datetime, hhmm: str) -> datetime:
    """The first `hhmm` on this computer's clock strictly after `after`, in UTC."""
    hour, minute = int(hhmm[:2]), int(hhmm[3:])
    day = after.astimezone().date()
    while True:
        at = datetime(day.year, day.month, day.day, hour, minute).astimezone()  # naive: local time
        if at > after:
            return at.astimezone(UTC)
        day += timedelta(days=1)


def due_after(r: Any, last: Mapping[str, Any] | None, retry_minutes: float) -> datetime:
    """When the routine of the row `r` is due, by its newest completed run as kept: a cadence after it began;
    at once (its creation) when it never completed. One set for a time of day (`fetch`) is due at the first
    such time after either. A page that moved to where the person signed for is read at once, and one nothing
    was read of once more after `retry_minutes`."""
    if r["at_time"]:
        usual = next_daily(_parse(last["started"] if last else r["created"]), r["at_time"])
    elif last is None:
        return _parse(r["created"])
    else:
        usual = _parse(last["started"]) + timedelta(seconds=int(r["cadence_s"]))
    if last and last.get("moved") and r["url"] != last["moved"]:
        return _parse(r["created"])
    if last and last.get("unread") and not last.get("again"):
        return min(usual, _parse(last["ended"]) + timedelta(minutes=retry_minutes))
    return usual


def min_cadence(kind: RoutineKind) -> int:
    """The shortest cadence a person may set: CADENCE_MIN_S, or the kind's own default when that is
    shorter (a twin's 300 s, so it can be set back to what it was)."""
    from athena.routines.kinds import CADENCE_S

    return min(CADENCE_MIN_S, CADENCE_S[kind])


class Routines:
    def __init__(self, store: Store, events: Events | None = None) -> None:
        self._store = store
        self._events = events
        self._claims: dict[str, str] = {}  # each routine that runs now, and since when
        self._claims_lock = threading.Lock()

    # --- the in-process single-flight claim ---------------------------------------------------------

    def claim(self, routine_id: str) -> bool:
        """Takes the routine's claim: False when a run of it is already going in this process."""
        with self._claims_lock:
            if routine_id in self._claims:
                return False
            self._claims[routine_id] = now_iso()
            return True

    def release(self, routine_id: str) -> None:
        with self._claims_lock:
            self._claims.pop(routine_id, None)

    def running(self, routine_id: str) -> bool:
        with self._claims_lock:
            return routine_id in self._claims

    def claims(self) -> dict[str, str]:
        """The routines that run now in this process, each with when its run began."""
        with self._claims_lock:
            return dict(self._claims)

    # --- reading ------------------------------------------------------------------------------------

    def _routine(self, r: Any, now: datetime | None = None) -> Routine:
        out: Routine = {
            "id": r["id"],
            "space_id": r["space_id"],
            "kind": cast("RoutineKind", r["kind"]),
            "name": r["name"],
            "cadence_s": int(r["cadence_s"]),
            "ceiling_usd": float(r["ceiling_usd"]),
            "state": "paused" if r["state"] == "paused" else "on",
            "can_wait": bool(r["can_wait"]) and r["kind"] != "twin",
        }
        if r["url"]:
            out["url"] = r["url"]
        if r["ask"]:
            out["ask"] = r["ask"]
        if r["at_time"]:
            out["at"] = r["at_time"]
        last = self.last(r["id"])
        if last is not None:
            out["last_run"] = last
        success = last if last is not None and last["outcome"] == SUCCESS else self.last_success(r["id"])
        if success is not None:
            out["last_success"] = success
        if r["kind"] == "fetch":
            self._mark_untrusted(r["space_id"], r["url"] or "", out)
            self._mark_moved(r["id"], out)
        if out["state"] == "on" and "trust" not in out:
            out["next_at"] = _iso(self.due_at(r["id"], int(r["cadence_s"]), r["created"]))
        asleep = wake.routine_asleep(self._store, r["id"], now)  # ADR 0051: what it missed while asleep
        if asleep is not None:
            out["asleep"] = asleep
        return out

    def of_space(self, space_id: str, now: datetime | None = None) -> list[Routine]:
        """The project's routines, read at `now` (the clock's time when not given)."""
        rows = self._store.query(
            "SELECT * FROM routines WHERE space_id = ? ORDER BY created, rowid", (space_id,)
        )
        return [self._routine(r, now) for r in rows]

    def everywhere(self) -> list[Routine]:
        """Every project's routines, project by project: what a page of all of them reads once. A project
        made since the last tick gets its default ones first, as its own page would give it."""
        for r in self._store.query(
            "SELECT id, kinds FROM spaces s WHERE id != '' AND COALESCE(life, '') != 'once'"
            " AND kept_turn IS NULL AND kinds LIKE '[_%'"
            " AND NOT EXISTS (SELECT 1 FROM routines WHERE space_id = s.id)"
        ):
            kept = set(json.loads(r["kinds"]))
            if any(kept.issuperset(needs) for needs in NEEDS.values()):
                self.set_defaults(r["id"])
        rows = self._store.query(
            "SELECT r.* FROM routines r JOIN spaces s ON s.id = r.space_id"
            " WHERE COALESCE(s.life, '') != 'once' ORDER BY s.rowid, r.created, r.rowid"
        )
        return [self._routine(r) for r in rows]

    def standing(self, space_id: str | None = None) -> list[Standing]:
        """What holds of each routine's runs, in one read (ADR 0061: the project list), for every
        routine in a project that is not closed, or for one project's."""
        where = "r.space_id != '' AND COALESCE(s.phase, '') != 'closed'"
        params: tuple[str, ...] = ()
        if space_id is not None:
            where, params = f"{where} AND r.space_id = ?", (space_id,)
        asked = {r["routine"] for r in self._store.query(ASKED)}

        def stands(r: Any) -> Standing:
            worked = _run(r, "completed") if r["completed"] else None
            told = _run(r, "told") if r["told"] else None
            on = r["state"] != "paused"
            failed = worked if on and worked and worked["outcome"] == "failed" else None
            moved = json.loads(r["completed"]).get("moved") if failed else None
            if moved and (r["id"] in asked or r["url"] != moved):
                failed = None  # the card asking for its new site is what waits, or it was signed since
            blocked = None
            if on and told and told["outcome"] == "skipped" and told.get("reason") in BLOCKING:
                blocked = told
            return Standing(r["id"], r["space_id"], on, failed, blocked)

        return readable(
            "how a routine stands", self._store.query(STANDING.format(where=where), params), stands
        )

    def coming(self, now: datetime, claims: Mapping[str, str]) -> list[Marked]:
        """When every routine runs next, in one read of them all: each that is on, in a project that is not
        closed, and can run (its page set, its site trusted). One that is due is there with the time it was
        due at, unless the host passed it over since: then what it waits for is the person's to do
        (`standing`), or there is nothing for it to do, and no time can be told. A routine that runs now
        (`claims`) is due after this run."""
        from athena.browser.sites import origin_of

        minutes = Params(Settings(self._store)).number("fetch_retry_minutes")
        trusted = {
            (r["space_id"], r["origin"]) for r in self._store.query("SELECT space_id, origin FROM sites")
        }
        asked = {r["routine"] for r in self._store.query(ASKED)}

        def comes(r: Any) -> Marked | None:
            if r["kind"] in NEEDS_PAGE and not r["url"]:
                return None
            if r["kind"] == "fetch" and (
                r["id"] in asked or (r["space_id"], origin_of(r["url"])) not in trusted
            ):
                return None
            began = claims.get(r["id"])
            last = json.loads(r["completed"]) if r["completed"] else None
            at = due_after(r, last if began is None else {"started": began}, minutes)
            if began is None and at <= now and r["passed_over"]:
                return None
            return Marked(r["id"], r["space_id"], r["name"], at)

        return readable("when a routine runs next", self._store.query(COMING), comes)

    def failed_since(self, since: str) -> list[Marked]:
        """The routines whose newest completed run failed and ended at `since` or after it, paused or not."""
        return readable(
            "a routine's failed run",
            self._store.query(FAILED, (since,)),
            lambda r: Marked(r["id"], r["space_id"], r["name"], _parse(r["at"])),
        )

    def ids(self) -> list[str]:
        return [r["id"] for r in self._store.query("SELECT id FROM routines ORDER BY created, rowid")]

    def get(self, routine_id: str) -> Routine:
        rows = self._store.query("SELECT * FROM routines WHERE id = ?", (routine_id,))
        if not rows:
            raise ApiError("unknown_ref", "there is no such routine")
        return self._routine(rows[0])

    def runs(self, routine_id: str) -> list[RoutineRun]:
        self.get(routine_id)
        rows = self._store.query(
            "SELECT body FROM routine_runs WHERE routine_id = ? ORDER BY started DESC, rowid DESC LIMIT ?",
            (routine_id, RUNS_KEPT),
        )
        return [_run(r) for r in rows]

    def last(self, routine_id: str) -> RoutineRun | None:
        rows = self._store.query(
            "SELECT body FROM routine_runs WHERE routine_id = ? ORDER BY started DESC, rowid DESC LIMIT 1",
            (routine_id,),
        )
        return _run(rows[0]) if rows else None

    def last_success(self, routine_id: str) -> RoutineRun | None:
        """The newest run that ran whole (outcome `ran`), or None when none did."""
        rows = self._store.query(
            "SELECT body FROM routine_runs WHERE routine_id = ? AND outcome = ? "
            "ORDER BY started DESC, rowid DESC LIMIT 1",
            (routine_id, SUCCESS),
        )
        return _run(rows[0]) if rows else None

    def last_completed(self, routine_id: str) -> RoutineRun | None:
        marks = ",".join("?" for _ in COMPLETED)
        rows = self._store.query(
            f"SELECT body FROM routine_runs WHERE routine_id = ? AND outcome IN ({marks}) "
            "ORDER BY started DESC, rowid DESC LIMIT 1",
            (routine_id, *COMPLETED),
        )
        return _run(rows[0]) if rows else None

    def recent(self, routine_id: str, limit: int, *, looked: bool = False) -> list[dict[str, Any]]:
        """The routine's newest `limit` completed runs, newest first, as kept (`KEPT` included). `looked`:
        only those that listed their page; a run written before that was kept counts when it ran whole or
        stopped part way."""
        marks = ",".join("?" for _ in COMPLETED)
        only = (
            " AND COALESCE(json_extract(body, '$.looked'), outcome IN ('ran', 'partial'))" if looked else ""
        )
        rows = self._store.query(
            f"SELECT body FROM routine_runs WHERE routine_id = ? AND outcome IN ({marks}){only}"
            " ORDER BY started DESC, rowid DESC LIMIT ?",
            (routine_id, *COMPLETED, limit),
        )
        return [json.loads(r["body"]) for r in rows]

    def ever_found(self, routine_id: str) -> bool:
        """Any run the routine still keeps listed an item."""
        rows = self._store.query(
            "SELECT EXISTS (SELECT 1 FROM routine_runs WHERE routine_id = ?"
            " AND json_extract(body, '$.found') > 0) AS n",
            (routine_id,),
        )
        return bool(rows[0]["n"])

    def due_at(self, routine_id: str, cadence_s: int, created: str) -> datetime:
        """When it is due (`due_after`), by its newest completed run."""
        rows = self._store.query("SELECT at_time, url FROM routines WHERE id = ?", (routine_id,))
        kept = self.recent(routine_id, 1)
        r = {
            "created": created,
            "cadence_s": cadence_s,
            "at_time": rows[0]["at_time"] if rows else None,
            "url": rows[0]["url"] if rows else None,
        }
        last = kept[0] if kept else None
        unread = last is not None and last.get("unread")  # only such a one asks how long to wait
        minutes = Params(Settings(self._store)).number("fetch_retry_minutes") if unread else 0
        return due_after(r, last, minutes)

    def due(self, routine_id: str, now: datetime | None = None) -> bool:
        rows = self._store.query("SELECT * FROM routines WHERE id = ?", (routine_id,))
        if not rows or rows[0]["state"] != "on":
            return False
        if rows[0]["kind"] == "fetch" and not self._trusted(rows[0]["space_id"], rows[0]["url"] or ""):
            return False  # it waits on the signature for its site
        at = self.due_at(routine_id, int(rows[0]["cadence_s"]), rows[0]["created"])
        return at <= (now or clock.now())

    # --- writing ------------------------------------------------------------------------------------

    def change(self, routine_id: str, body: RoutineBody) -> Routine:
        found = self.get(routine_id)
        if not isinstance(body, dict):
            raise ApiError("bad_request", "send a JSON object")
        unknown = set(body) - {"state", "can_wait", "cadence_s", "url"}
        if unknown:
            raise ApiError("bad_request", f"a routine has no field {sorted(unknown)[0]}")
        sets: dict[str, Any] = {}
        if "state" in body:
            if body["state"] not in ("on", "paused"):
                raise ApiError("bad_request", "state is on or paused")
            sets["state"] = body["state"]
        if "can_wait" in body:
            wait = body["can_wait"]
            if not isinstance(wait, bool):
                raise ApiError("bad_request", "can_wait is true or false")
            if wait and found["kind"] == "twin":  # someone on the other side is waiting for an answer
                raise ApiError(
                    "bad_request", "a twin answers people who are waiting for it, so its routine cannot wait"
                )
            sets["can_wait"] = int(wait)
        if "cadence_s" in body:
            cadence = body["cadence_s"]
            least = min_cadence(found["kind"])
            if isinstance(cadence, bool) or not isinstance(cadence, int) or cadence < least:
                raise ApiError(
                    "bad_request",
                    f"a routine runs at most every {least // 60} minutes (cadence_s >= {least})",
                )
            sets["cadence_s"] = cadence
        if "url" in body:
            url = body["url"].strip() if isinstance(body["url"], str) else ""
            parts = urlsplit(url)
            if parts.scheme.lower() not in ("http", "https") or not parts.netloc or len(url) > URL_MAX:
                raise ApiError(
                    "bad_request", "a routine's page is a web address starting with http:// or https://"
                )
            if found["kind"] == "fetch" and not self._trusted(found["space_id"], url):
                raise ApiError("bad_request", "a schedule reads only a site this project trusts")
            sets["url"] = url
        if "cadence_s" in sets and found["kind"] == "fetch":
            sets["at_time"] = None  # an interval replaces a time of day
        if sets:
            assigns = ", ".join(f"{k} = ?" for k in sets)
            self._store.run(f"UPDATE routines SET {assigns} WHERE id = ?", (*sets.values(), routine_id))
        after = self.get(routine_id)
        if sets:
            self.publish(after)
        return after

    def _trusted(self, space_id: str, url: str) -> bool:
        from athena.browser.sites import origin_of

        origin = origin_of(url)
        return bool(
            origin
            and self._store.query("SELECT 1 FROM sites WHERE space_id = ? AND origin = ?", (space_id, origin))
        )

    def _mark_untrusted(self, space_id: str, url: str, out: Routine) -> None:
        """A `fetch` whose site the project does not trust reads nothing (LIFECYCLE.md, 2 and 5): said on
        the routine, with the card that would trust the site while one waits."""
        from athena.browser.sites import origin_of

        if self._trusted(space_id, url):
            return
        cards = self._store.query(
            "SELECT id FROM cards WHERE space_id = ? AND action = 'site_trust' AND state = 'waiting'"
            " AND json_extract(args, '$.origin') = ? ORDER BY created, rowid LIMIT 1",
            (space_id, origin_of(url)),
        )
        out["trust"] = "waiting" if cards else "missing"
        if cards:
            out["trust_card"] = cards[0]["id"]

    def _mark_moved(self, routine_id: str, out: Routine) -> None:
        """A `fetch` whose site moved waits on the card that would trust the new address."""
        cards = self._store.query(
            "SELECT id FROM cards WHERE action = 'site_trust' AND state = 'waiting'"
            " AND json_extract(args, '$.routine') = ? ORDER BY created, rowid LIMIT 1",
            (routine_id,),
        )
        if cards:
            out["trust"], out["trust_card"] = "waiting", cards[0]["id"]
            out.pop("next_at", None)

    def add_fetch(
        self, space_id: str, name: str, url: str, ask: str, cadence_s: int, at: str | None
    ) -> Routine:
        """A static project's schedule (LIFECYCLE.md, 5), checked by `athena.standing.schedules`."""
        routine_id = mint(ROUTINE_PREFIX)
        self._store.run(
            "INSERT INTO routines(id, space_id, kind, name, cadence_s, ceiling_usd, state, url, created,"
            " ask, at_time) VALUES (?,?,'fetch',?,?,?,'on',?,?,?,?)",
            (routine_id, space_id, name, cadence_s, ROUTINE_CEILING_CENTS / 100, url, now_iso(), ask, at),
        )
        routine = self.get(routine_id)
        self.publish(routine)
        return routine

    def remove(self, routine_id: str) -> None:
        """Takes a routine and its runs away; the records it kept stay."""
        with self._store.tx() as db:
            db.execute("DELETE FROM routine_runs WHERE routine_id = ?", (routine_id,))
            db.execute("DELETE FROM routines WHERE id = ?", (routine_id,))

    def write_run(self, run: RoutineRun) -> bool:
        """Appends a finished run and prunes the routine's oldest past RUNS_KEPT, never its newest
        success. False when the routine is gone (its space was erased while it ran): nothing is written."""
        with self._store.tx() as db:
            found = db.execute("SELECT space_id FROM routines WHERE id = ?", (run["routine_id"],)).fetchone()
            if found is None:
                return False
            if cast("dict[str, Any]", run).get("unread"):  # one more try for one miss, never a second
                before = db.execute(
                    "SELECT body FROM routine_runs WHERE routine_id = ? AND outcome IN "
                    "('ran', 'partial', 'failed') ORDER BY started DESC, rowid DESC LIMIT 1",
                    (run["routine_id"],),
                ).fetchone()
                last = json.loads(before["body"]) if before else {}
                cast("dict[str, Any]", run)["again"] = bool(last.get("unread")) and not last.get("again")
            db.execute(
                "INSERT INTO routine_runs(id, space_id, routine_id, started, ended, outcome, body) "
                "VALUES (?,?,?,?,?,?,?)",
                (
                    run["id"],
                    found["space_id"],
                    run["routine_id"],
                    run["started"],
                    run.get("ended"),
                    run["outcome"],
                    json.dumps(run, ensure_ascii=False),
                ),
            )
            rid = run["routine_id"]
            db.execute(
                "DELETE FROM routine_runs WHERE routine_id = ? AND id NOT IN ("
                "SELECT id FROM (SELECT id FROM routine_runs WHERE routine_id = ? "
                "ORDER BY started DESC, rowid DESC LIMIT ?) "
                "UNION SELECT id FROM (SELECT id FROM routine_runs WHERE routine_id = ? AND outcome = ? "
                "ORDER BY started DESC, rowid DESC LIMIT 1) "
                "UNION SELECT id FROM (SELECT id FROM routine_runs WHERE routine_id = ? "
                "AND outcome IN ('ran', 'partial', 'failed') ORDER BY started DESC, rowid DESC LIMIT 1))",
                (rid, rid, RUNS_KEPT, rid, SUCCESS, rid),
            )
        return True

    def publish(self, routine: Routine, finds: FindsNotice | None = None) -> None:
        if self._events is None:
            return
        event: AppEvent = {"type": "routine", "space_id": routine["space_id"], "routine": routine}
        if finds is not None:
            event["finds"] = finds
        self._events.publish(event)

    def _insert(self, space_id: str, routine_id: str, kind: RoutineKind, cadence_s: int) -> None:
        from athena.routines.kinds import NAME

        self._store.run(
            "INSERT INTO routines(id, space_id, kind, name, cadence_s, ceiling_usd, state, url, created) "
            "VALUES (?,?,?,?,?,?,?,?,?)",
            (
                routine_id,
                space_id,
                kind,
                NAME[kind],
                cadence_s,
                ROUTINE_CEILING_CENTS / 100,
                "on",
                None,
                now_iso(),
            ),
        )

    def _retire(self, routine_id: str) -> None:
        """A default the project no longer needs: removed when it never ran, else paused (its runs stay)."""
        ran = self._store.query("SELECT 1 FROM routine_runs WHERE routine_id = ? LIMIT 1", (routine_id,))
        if ran:
            self._store.run("UPDATE routines SET state = 'paused' WHERE id = ?", (routine_id,))
        else:
            self._store.run("DELETE FROM routines WHERE id = ?", (routine_id,))

    def ensure_defaults(self, space_id: str) -> list[Routine]:
        """`set_defaults`, and the project's routines as they are then."""
        self.set_defaults(space_id)
        return self.of_space(space_id) if self._takes_routines(space_id) else []

    def _takes_routines(self, space_id: str) -> bool:
        """LIFECYCLE.md §1: nothing runs in a need between visits."""
        return not self._store.query("SELECT 1 FROM spaces WHERE id = ? AND life = 'once'", (space_id,))

    def set_defaults(self, space_id: str) -> None:
        """The project's default routines for the kinds it keeps (watch: creator+track; inbox: thread;
        stats: stat, in a channel; outreach: agreement+thread) and one `twin:<id>` routine per live twin;
        idempotent."""
        from athena.routines.kinds import CADENCE_S

        rows = self._store.query("SELECT kinds, life, kept_turn FROM spaces WHERE id = ?", (space_id,))
        if not rows or space_id == "":
            raise ApiError("unknown_ref", "no such project")
        if rows[0]["life"] == "once":
            return
        # A project kept from a need was never signed to run anything, so its kinds bring no routine.
        kept = set() if rows[0]["kept_turn"] is not None else set(json.loads(rows[0]["kinds"] or "[]"))
        have = {
            r["kind"]: r for r in self._store.query("SELECT * FROM routines WHERE space_id = ?", (space_id,))
        }
        for kind, needs in NEEDS.items():
            fed = all(k in kept for k in needs)
            wanted = fed and (kind not in ANY_OF or any(k in kept for k in ANY_OF[kind]))
            row = have.get(kind)
            if wanted and row is None:
                self._insert(space_id, mint(ROUTINE_PREFIX), kind, CADENCE_S[kind])
            # One made before this project had to be a channel is the person's once they gave it a page
            # or it ran to an end.
            elif (
                not wanted
                and row is not None
                and row["state"] == "on"
                and not (fed and (row["url"] or self.last_completed(row["id"])))
            ):
                self._retire(row["id"])
        # One routine per live twin of the project; a twin that is gone takes its routine with it. A
        # twin that is paused keeps its routine, which skips `no_twin` until it is live again.
        twins = {
            r["id"]: r["state"]
            for r in self._store.query("SELECT id, state FROM twins WHERE space_id = ?", (space_id,))
        }
        set_cadence = twin_cadence()
        for r in self._store.query(
            "SELECT id, cadence_s FROM routines WHERE space_id = ? AND kind = 'twin'", (space_id,)
        ):
            twin_id = r["id"].removeprefix(TWIN_PREFIX)
            if twin_id not in twins:
                with self._store.tx() as db:
                    db.execute("DELETE FROM routine_runs WHERE routine_id = ?", (r["id"],))
                    db.execute("DELETE FROM routines WHERE id = ?", (r["id"],))
            elif set_cadence is not None and r["cadence_s"] != set_cadence:
                self._store.run("UPDATE routines SET cadence_s = ? WHERE id = ?", (set_cadence, r["id"]))
        for twin_id, state in twins.items():
            routine_id = TWIN_PREFIX + twin_id
            if state == "live" and not self._store.query(
                "SELECT 1 FROM routines WHERE id = ?", (routine_id,)
            ):
                self._insert(space_id, routine_id, "twin", set_cadence or CADENCE_S["twin"])

    def spaces_with_work(self) -> dict[str, tuple[Any, ...]]:
        """Every open project that keeps a kind, has a twin, or already has routines: what a tick ensures,
        each with all that `set_defaults` decides by. While that is the same as last time, so is what the
        project has, and a tick needs not go through it. Three reads, however many projects."""
        rows = self._store.query(
            "SELECT id, kinds, kept_turn FROM spaces WHERE id != '' AND COALESCE(life, '') != 'once' AND "
            "COALESCE(phase, '') != 'closed' AND ((kinds IS NOT NULL AND kinds != '[]') "
            "OR id IN (SELECT space_id FROM twins) OR id IN (SELECT space_id FROM routines)) "
            "ORDER BY created, rowid"
        )
        has: dict[str, list[tuple[Any, ...]]] = {r["id"]: [(r["kinds"], r["kept_turn"])] for r in rows}
        for sql in (
            "SELECT space_id, id, state FROM twins ORDER BY id",
            "SELECT space_id, id, kind, cadence_s, state, url FROM routines ORDER BY id",
        ):
            for r in self._store.query(sql):
                if r["space_id"] in has:
                    has[r["space_id"]].append(tuple(r)[1:])
        return {space_id: tuple(parts) for space_id, parts in has.items()}

    def on_ids(self) -> list[str]:
        """The routines that are on, in the order they were made: the ones that can be due."""
        rows = self._store.query("SELECT id FROM routines WHERE state = 'on' ORDER BY created, rowid")
        return [r["id"] for r in rows]


def new_run(routine_id: str) -> RoutineRun:
    return {
        "id": mint(RUN_PREFIX),
        "routine_id": routine_id,
        "started": now_iso(),
        "outcome": "ran",
        "found": 0,
        "kept": 0,
        "cards": 0,
    }

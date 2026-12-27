"""The watched plans (ADR 0071): when each is read, what is kept, and how it stands now.

A plan's row (`usage_sources`) holds its last good answer whole, so a failed read leaves the windows as they
were, and a window the program no longer names is no longer shown. The readings beside it are only ever
added to: they are the history, and what the pace is worked out from. How old a reading is, and what follows
from that, is worked out when it is asked for and never stored."""

from __future__ import annotations

import json
import logging
import math
import os
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, Literal, cast

from athena import clock
from athena.clock import iso, parse_iso
from athena.contracts import EngineId, UsageHistory, UsagePlan, UsagePlanState, UsageReading, UsageWindow
from athena.engine import known
from athena.errors import ApiError
from athena.usage.accounts import DEFAULT_ID, Accounts, mark, source_of
from athena.usage.pace import SAME_RESET, Point, elapsed, outlook, same_window
from athena.usage.params import Params
from athena.usage.readers import (
    CLAUDE_UNREADABLE,
    CODEX_UNREADABLE,
    ReadFailure,
    Reading,
    read_claude,
    read_codex,
)

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.store import Store

log = logging.getLogger(__name__)

CODEX = "plan:codex"
CODEX_LABEL = "ChatGPT plan"
#: A window that does not move still gets a reading this often, so a flat line is a known one.
KEEP_EVERY = timedelta(hours=1)

PlanEngine = Literal["claude_code", "codex"]
PROGRAM_NAMES: dict[PlanEngine, str] = {"claude_code": "Claude Code", "codex": "Codex"}
UNREADABLE: dict[PlanEngine, str] = {"claude_code": CLAUDE_UNREADABLE, "codex": CODEX_UNREADABLE}


class Plans:
    def __init__(self, store: Store, params: Params, accounts: Accounts) -> None:
        self._store, self._params, self._accounts = store, params, accounts
        self._billed: set[str] = set()  # sources whose question cost tokens: only the person asks again

    # --- which, and whether ---------------------------------------------------------------------------

    def _watched(self, daemon: Daemon, engine: PlanEngine) -> bool:
        choice = self._params.get(f"watch.{engine}")
        return choice == "on" or (choice == "auto" and engine in self._in_use(daemon))

    def _in_use(self, daemon: Daemon) -> set[EngineId | None]:
        """The engines Settings and the open projects would run on. With nothing chosen or pinned the engine
        is never one with a plan (ADR 0032), so no key has to be unsealed to know it."""
        stored = daemon.settings.engine_choice().strip()
        rows = self._store.query(
            "SELECT DISTINCT engine FROM spaces WHERE engine IS NOT NULL AND COALESCE(phase, '') != 'closed'"
        )
        chosen = [stored or os.environ.get("ATHENA_ENGINE", ""), *(str(r["engine"]) for r in rows)]
        return {known(c) for c in chosen}

    def _program(self, engine: PlanEngine) -> str | None:
        programs = self._accounts.programs
        return programs.claude() if engine == "claude_code" else programs.codex()

    def who(self, source: str) -> str | None:
        """The mark of the account a plan belongs to, by which the person's other computers know it as the
        same one (ADR 0118); None while nobody said whose it is."""
        if source == CODEX:
            rows = self._store.query("SELECT body FROM usage_sources WHERE id = ?", (source,))
            who = _kept(rows[0]["body"]).get("who") if rows else None
            return who if isinstance(who, str) else None
        account = source.removeprefix(source_of(""))
        email = next((a.get("email") for a in self._accounts.rows() if a["id"] == account), None)
        return mark("claude_code", email) if email else None

    @staticmethod
    def is_own(source: str) -> bool:
        """The account the computer itself is signed in to, which the person gave no name."""
        return source == source_of(DEFAULT_ID)

    # --- the view -------------------------------------------------------------------------------------

    def view(self, daemon: Daemon, now: datetime | None = None) -> list[UsagePlan]:
        """Every plan, its state and windows as they stand at `now`. Reads rows only; starts nothing."""
        now = now or clock.now()
        out: list[UsagePlan] = []
        for account in self._accounts.rows():
            plan = self._plan(daemon, source_of(account["id"]), "claude_code", account["label"], now)
            plan["active"] = account["active"]
            plan["account_id"] = account["id"]
            if "plan" in account:
                plan["plan"] = account["plan"]
            out.append(plan)
        out.append(self._plan(daemon, CODEX, "codex", CODEX_LABEL, now))
        return out

    def plan_for(self, daemon: Daemon, engine: EngineId, now: datetime | None = None) -> UsagePlan | None:
        """The plan `engine`'s next call would use (for Claude, the active account's); None when none."""
        if engine not in PROGRAM_NAMES:
            return None
        return next((p for p in self.view(daemon, now) if p["engine"] == engine and p["active"]), None)

    def _plan(self, daemon: Daemon, source: str, engine: PlanEngine, label: str, now: datetime) -> UsagePlan:
        rows = self._store.query("SELECT * FROM usage_sources WHERE id = ?", (source,))
        row = dict(rows[0]) if rows else {}
        watched = self._watched(daemon, engine)
        state, reason = self._state(daemon, engine, row, watched, now)
        kept = _kept(row.get("body"))
        plan: UsagePlan = {
            "source": source,
            "engine": engine,
            "label": label,
            "state": state,
            "watched": watched,
            "active": True,
            "windows": [],
        }
        last_ok = parse_iso(row["last_ok"]) if row.get("last_ok") else None
        if last_ok is not None:
            plan["last_ok"] = iso(last_ok)
            plan["windows"] = [self._window(source, w, last_ok, now) for w in kept["windows"]]
        if isinstance(kept.get("plan"), str):
            plan["plan"] = kept["plan"]
        if reason is not None:
            plan["reason"] = reason
        return plan

    def _state(
        self, daemon: Daemon, engine: PlanEngine, row: dict[str, Any], watched: bool, now: datetime
    ) -> tuple[UsagePlanState, str | None]:
        """The plan's state and, unless it is ok, why. What stops Athena from asking comes first: then the
        last answer says nothing about now."""
        name = PROGRAM_NAMES[engine]
        if daemon.settings.local_only():
            return "local_only", f"Local-only is on, so Athena does not ask {name} about the plan."
        if self._program(engine) is None:
            return "not_installed", f"{name} is not on this computer."
        if not watched:
            if self._params.get(f"watch.{engine}") == "off":
                return "off", "You switched watching this plan off."
            return "off", f"No engine in use runs on {name}, so this plan is not watched."
        kind, said = row.get("error_kind"), row.get("last_error")
        if kind in ("signed_out", "unreadable"):
            return cast("UsagePlanState", kind), str(said)
        last_ok = parse_iso(row["last_ok"]) if row.get("last_ok") else None
        if last_ok is None:
            return "unread", str(said) if said else "This plan was not read yet."
        if said:
            return "stale", f"{said} These are the figures from before."
        if self.too_old(last_ok, now):
            return "stale", "This plan was not read for a while, so the figures may be out of date."
        return "ok", None

    def too_old(self, read_at: datetime, now: datetime) -> bool:
        """Whether figures read then still stand. A reading from later than now means the clock was set back:
        its age is not known."""
        return not -SAME_RESET <= now - read_at <= self._params.number("stale_rounds") * self._every()

    def _every(self) -> timedelta:
        return timedelta(minutes=self._params.number("poll_min"))

    def _recent(self) -> timedelta:
        return timedelta(hours=self._params.number("pace_recent_h"))

    def _window(self, source: str, kept: dict[str, Any], read_at: datetime, now: datetime) -> UsageWindow:
        window: UsageWindow = {
            "id": kept["id"],
            "label": kept["label"],
            "state": "ok",
            "read_at": iso(read_at),
            "pace": "unknown",
        }
        length_s = kept.get("length_s")
        if length_s:
            window["length_s"] = length_s
        resets_at = parse_iso(kept["resets_at"]) if kept.get("resets_at") else None
        if resets_at is not None and resets_at <= now:  # a new window began, and nothing was read of it
            window["state"] = "rolled"
            return window
        window["used_pct"] = kept["used_pct"]
        if resets_at is not None:
            window["resets_at"] = iso(resets_at)
        gone = elapsed(resets_at, length_s, now)
        if gone is not None:
            window["elapsed_pct"] = round(gone * 100, 1)
        points = self._points(source, kept, resets_at, read_at)
        ahead = outlook(
            points,
            resets_at,
            length_s,
            self._params.number("pace_band_pct"),
            self._params.number("pace_after_pct") / 100,
            self._recent(),
        )
        window["pace"] = ahead.pace
        if ahead.run_out_at is not None:
            window["run_out_at"] = iso(ahead.run_out_at)
        if ahead.unused_pct is not None:
            window["unused_pct"] = round(ahead.unused_pct, 1)
        return window

    def _points(
        self, source: str, kept: dict[str, Any], resets_at: datetime | None, read_at: datetime
    ) -> list[Point]:
        """This window's recent readings (`pace_recent_h`), oldest first, and the use as it was last read."""
        rows = self._store.query(
            "SELECT used_pct, resets_at, at FROM usage_readings WHERE source = ? AND window = ? AND at >= ? "
            "AND at < ? ORDER BY at, rowid",
            (source, kept["id"], iso(read_at - self._recent()), iso(read_at)),
        )
        points: list[Point] = []
        for r in rows:
            at = parse_iso(r["at"])
            if at is not None and same_window(_time(r["resets_at"]), resets_at):
                points.append(Point(at, float(r["used_pct"])))
        return [*points, Point(read_at, float(kept["used_pct"]))]

    # --- reading --------------------------------------------------------------------------------------

    def poll(self, daemon: Daemon, *, force: bool = False, now: datetime | None = None) -> bool:
        """Reads each watched plan that is due (`force`: all of them now). Blocking. True when anything
        a window shows has changed. Never raises for a program that failed: its row says why."""
        now = now or clock.now()
        if daemon.settings.local_only():
            return self._accounts.take_news()
        due = self._due(daemon, now, force)
        before = self.view(daemon, now) if due else []
        for source, engine in due:
            if daemon.settings.local_only():  # switched on meanwhile
                break
            self._read(daemon, source, engine, now)
        if self._watched(daemon, "claude_code") and self._program("claude_code") is not None:
            self._accounts.look_due(now, force=force)
        if due:
            self._prune(now)
        news = self._accounts.take_news()
        return news or (bool(due) and self.view(daemon, now) != before)

    def _due(self, daemon: Daemon, now: datetime, force: bool) -> list[tuple[str, PlanEngine]]:
        sources: list[tuple[str, PlanEngine]] = []
        if self._watched(daemon, "claude_code") and self._program("claude_code") is not None:
            sources += [(source_of(a["id"]), "claude_code") for a in self._accounts.rows()]
        if self._watched(daemon, "codex") and self._program("codex") is not None:
            sources.append((CODEX, "codex"))
        if force:
            self._billed.clear()
            return sources
        checked = {
            r["id"]: _time(r["checked"]) for r in self._store.query("SELECT id, checked FROM usage_sources")
        }

        def waits(source: str) -> bool:
            last = checked.get(source)
            # A check from later than now means the clock was set back: it is due.
            return source in self._billed or (last is not None and timedelta(0) <= now - last < self._every())

        return [s for s in sources if not waits(s[0])]

    def _read(self, daemon: Daemon, source: str, engine: PlanEngine, now: datetime) -> None:
        """One plan asked, and what came of it kept. Nothing it does stops the next one."""
        try:
            reading = self._ask(source, engine, now)
        except ReadFailure as e:
            if daemon.settings.local_only():  # it was stopped for that, which says nothing of the plan
                return
            if e.billed:
                self._billed.add(source)
            self._keep_failure(source, e.kind, e.reason, now)
        except ApiError:  # the account was removed meanwhile
            return
        except Exception as e:
            log.warning("a plan could not be read (%s)", type(e).__name__)
            self._keep_failure(source, "unreadable", UNREADABLE[engine], now)
        else:
            self._keep(source, reading, now)

    def _ask(self, source: str, engine: PlanEngine, now: datetime) -> Reading:
        programs, stop = self._accounts.programs, self._accounts.local_only
        program = self._program(engine)
        if program is None:
            raise ReadFailure("no_answer", f"{PROGRAM_NAMES[engine]} is not on this computer.")
        if engine == "codex":
            return read_codex(programs.run, program, stop)
        folder = self._accounts.folder_of(source.removeprefix(source_of("")))
        if folder is not None and not folder.is_dir():  # Claude Code would make it again
            raise ReadFailure("unreadable", "The folder of this account is not there any more.")
        return read_claude(programs.run, program, folder, stop, now)

    def _there(self, source: str) -> bool:
        """Whether the plan still has an account: one removed while it was read leaves nothing behind."""
        return source == CODEX or self._accounts.exists(source.removeprefix(source_of("")))

    def _keep_failure(self, source: str, kind: str, reason: str, now: datetime) -> None:
        with self._store.tx() as db:
            if not self._there(source):
                return
            db.execute(
                "INSERT INTO usage_sources(id, last_error, error_kind, checked) VALUES (?, ?, ?, ?) "
                "ON CONFLICT(id) DO UPDATE SET last_error = excluded.last_error, "
                "error_kind = excluded.error_kind, checked = excluded.checked",
                (source, reason, kind, iso(now)),
            )

    def _keep(self, source: str, reading: Reading, now: datetime) -> None:
        at = iso(now)
        body: dict[str, Any] = {"windows": []}
        if reading.plan is not None:
            body["plan"] = reading.plan
        if reading.account is not None:
            body["who"] = mark("codex", reading.account)
        with self._store.tx() as db:
            if not self._there(source):
                return
            for w in reading.windows:
                resets = iso(w.resets_at) if w.resets_at is not None else None
                kept = {"id": w.id, "label": w.label, "used_pct": w.used_pct, "length_s": w.length_s}
                body["windows"].append(kept if resets is None else kept | {"resets_at": resets})
                last = db.execute(
                    "SELECT used_pct, resets_at, at FROM usage_readings WHERE source = ? AND window = ? "
                    "ORDER BY at DESC, rowid DESC LIMIT 1",
                    (source, w.id),
                ).fetchone()
                last_at = _time(last["at"]) if last is not None else None
                if (
                    last is not None
                    and last_at is not None
                    and last["used_pct"] == w.used_pct
                    and same_window(_time(last["resets_at"]), w.resets_at)
                    and now - last_at < KEEP_EVERY
                ):
                    continue
                db.execute(
                    "INSERT INTO usage_readings(id, source, window, label, used_pct, resets_at, length_s, at)"
                    " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (clock.mint("use_"), source, w.id, w.label, w.used_pct, resets, w.length_s, at),
                )
            db.execute(
                "INSERT INTO usage_sources(id, last_ok, checked, body) VALUES (?, ?, ?, ?) "
                "ON CONFLICT(id) DO UPDATE SET last_ok = excluded.last_ok, checked = excluded.checked, "
                "body = excluded.body, last_error = NULL, error_kind = NULL",
                (source, at, at, json.dumps(body)),
            )

    def _prune(self, now: datetime) -> None:
        cutoff = iso(now - timedelta(days=self._params.number("history_days")))
        self._store.run("DELETE FROM usage_readings WHERE at < ?", (cutoff,))

    # --- history --------------------------------------------------------------------------------------

    def history(self, source: str, window: str, days: int, now: datetime | None = None) -> UsageHistory:
        """The kept readings of one plan's window over the last `days`, oldest first."""
        known_window = self._store.query(
            "SELECT 1 FROM usage_readings WHERE source = ? AND window = ? LIMIT 1", (source, window)
        )
        if not known_window:
            raise ApiError("unknown_ref", "there are no readings of that plan and limit")
        # No further back than readings are kept, so any number of days is a date there is.
        back = min(days, math.ceil(self._params.number("history_days")))
        rows = self._store.query(
            "SELECT used_pct, resets_at, at FROM usage_readings WHERE source = ? AND window = ? AND at >= ? "
            "ORDER BY at, rowid",
            (source, window, iso((now or clock.now()) - timedelta(days=back))),
        )
        readings: list[UsageReading] = []
        for r in rows:
            reading: UsageReading = {"at": r["at"], "used_pct": r["used_pct"]}
            if r["resets_at"]:
                reading["resets_at"] = r["resets_at"]
            readings.append(reading)
        return {"source": source, "window": window, "readings": readings}


def _time(text: str | None) -> datetime | None:
    return parse_iso(text) if text else None


def _kept(body: str | None) -> dict[str, Any]:
    """The last good answer as it was kept; no windows when it does not read."""
    try:
        kept = json.loads(body or "{}")
        windows = kept.get("windows", [])
        whole = all({"id", "label", "used_pct"} <= set(w) for w in windows)
    except (ValueError, AttributeError, TypeError):
        return {"windows": []}
    return {**kept, "windows": windows if whole else []}

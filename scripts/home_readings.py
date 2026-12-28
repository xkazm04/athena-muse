"""How the plans of a made-up life were used in the days before it is served (ADR NEXT-sp): a reading of every
limit, as far back as readings are kept or as the life goes. All invented.

`home_around.py` says how each plan stands at the moment it is filled and calls `put`, which reads each plan
once as she would, and has the plans' own store keep that with the figures of every moment before. What was
used then follows the calls `home_ledger.py` wrote: a week with few of them is a quiet one here too, and one
with many can be full before it ends. The ledger does not say which of two accounts a call went on, so each
week they share it out anew."""

from __future__ import annotations

import random
from bisect import bisect_left
from collections.abc import Iterator
from dataclasses import replace
from datetime import datetime, timedelta
from statistics import median
from typing import TYPE_CHECKING

from athena import clock
from athena.app import Daemon
from athena.usage.accounts import source_of
from athena.usage.plans import CODEX, PlanEngine

if TYPE_CHECKING:
    from home_around import Around, Limit, Plan

SEED = 20261228
HOUR, DAY, WEEK = timedelta(hours=1), timedelta(days=1), timedelta(days=7)
#: A life without a ledger was read this long.
SHORT = 36 * HOUR
#: Every hour in the last days, where sessions are looked at one by one; before that so often.
CLOSELY, SELDOM = 8 * DAY, 3 * HOUR
#: Within this the pace of late holds, from which the outlook is worked out (`pace_recent_h`).
OF_LATE = DAY
#: In the middle of all weeks a plan is used as much as this one will be, but no more than this (percent).
USUAL_MOST = 72.0
#: A session among the others is used less than one that is looked at while she works.
OF_A_SESSION = 0.6


class Past:
    """How much of each limit was used at a moment before the life was filled."""

    def __init__(self, daemon: Daemon, around: Around, filled: datetime) -> None:
        self.filled = filled
        kept = timedelta(days=daemon.usage.params.number("history_days"))
        rows = daemon.store.query(
            "SELECT ts, engine FROM ledger WHERE engine IN ('claude_code', 'codex') AND ts >= ? AND ts <= ?"
            " ORDER BY ts",
            (clock.iso(filled - kept - WEEK), clock.iso(filled)),
        )
        calls = [(at, r["engine"]) for r in rows if (at := clock.parse_iso(r["ts"])) is not None]
        self.since = max(calls[0][0], filled - kept) if calls else filled - SHORT
        #: By the plan's account: when each of its calls was, the oldest first.
        self.calls: dict[str, list[datetime]] = {}
        if around.codex is not None:
            self.calls[around.codex.account] = [at for at, engine in calls if engine == "codex"]
        self._share([p.account for p in around.claude], [at for at, engine in calls if engine != "codex"])
        self._usual: dict[tuple[str, str], float] = {}

    def _share(self, accounts: list[str], calls: list[datetime]) -> None:
        draw = random.Random(SEED)
        weights: dict[int, list[float]] = {}
        for account in accounts:
            self.calls[account] = []
        for at in calls:
            week = (self.filled - at) // WEEK
            if week not in weights:
                weights[week] = [draw.uniform(0.5, 1) for _ in accounts]
            self.calls[draw.choices(accounts, weights[week])[0]].append(at)

    def at(self, plan: Plan, limit: Limit, when: datetime) -> tuple[int, datetime]:
        """How much is used at `when`, and the reset it counts to."""
        ends = self.filled + timedelta(hours=limit.hours)
        began = ends - limit.length
        calls = self.calls.get(plan.account)
        if not calls or (when >= began and (limit.length < WEEK or when >= self.filled - OF_LATE)):
            return limit.at(when, self.filled)
        if when >= began:  # this week, before the pace of late: from nothing to where that begins
            then = self.filled - OF_LATE
            used, _ = limit.at(then, self.filled)
            whole = _between(calls, began, then)
            part = _between(calls, began, when) / whole if whole else (when - began) / (then - began)
            return round(used * part), ends
        ends -= (ends - when) // limit.length * limit.length
        used_then = _between(calls, ends - limit.length, when) * self._a_call(plan, limit, calls)
        return round(min(100.0, used_then)), ends

    def _a_call(self, plan: Plan, limit: Limit, calls: list[datetime]) -> float:
        """So much of a limit one call takes, in percent, that the usual window comes to what is usual."""
        key = plan.account, limit.ident
        if key not in self._usual:
            counts = []
            ends = self.filled + timedelta(hours=limit.hours) - limit.length
            while ends - limit.length >= calls[0]:
                counts.append(_between(calls, ends - limit.length, ends))
                ends -= limit.length
            wanted = min(USUAL_MOST, limit.used + limit.a_day * limit.hours / 24)
            if limit.length < WEEK:
                wanted *= OF_A_SESSION
            busy = [n for n in counts if n]
            self._usual[key] = wanted / median(busy) if busy else 0.0
        return self._usual[key]

    def moments(self) -> Iterator[datetime]:
        """When the plans were read, the oldest first and the hour before the life was filled last."""
        hours = int((self.filled - self.since) / HOUR)
        close, seldom = CLOSELY // HOUR, SELDOM // HOUR
        for back in range(hours, 0, -1):
            if back <= close or back % seldom == 0:
                yield self.filled - back * HOUR


def _between(calls: list[datetime], since: datetime, until: datetime) -> int:
    return bisect_left(calls, until) - bisect_left(calls, since)


def put(daemon: Daemon, around: Around, filled: datetime) -> None:
    """A reading of every plan at each of those moments."""
    plans, past = daemon.usage.plans, Past(daemon, around, filled)
    sources: list[tuple[str, PlanEngine, Plan]] = [
        (source_of(row["id"]), "claude_code", plan)
        for row, plan in zip(daemon.usage.accounts.rows(), around.claude, strict=True)
    ]
    if around.codex is not None:
        sources.append((CODEX, "codex", around.codex))
    moments = list(past.moments())
    with daemon.store.tx():
        for source, engine, plan in sources:
            read = plans._ask(source, engine, filled)
            limits = {limit.ident: limit for limit in plan.limits}
            for when in moments:
                windows = []
                for window in read.windows:
                    used, ends = past.at(plan, limits[window.id], when)
                    windows.append(replace(window, used_pct=float(used), resets_at=ends))
                plans._keep(source, replace(read, windows=type(read.windows)(windows)), when)

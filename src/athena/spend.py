"""Spend limits before the call (ADR 0043, amended by ADR 0062): a project may cap what Athena spends in
a month and in one turn, the person may cap a month over every project (ADR 0083, 5; ADR 0090, 4), and
every model call is estimated, checked and reserved before it is made.

The rules, each a pure function here:

1. **The estimate** (`guess`) is made from what is about to be sent:
   - input tokens from the prompt's size (`CHARS_PER_TOKEN` characters a token, rounded up);
   - output tokens from the engine's `max_tokens` (the most it may answer), else `OUTPUT_TOKENS`;
   - the rate from `engine/prices.py`.

   It is an estimate (est.), never a bill.
2. **Only a metered engine spends money per call** (`METERED`: every engine whose manifest bills the
   person's own key per token, ADR 0034: the Muse API and the Claude API). An engine on the person's
   plan (Claude Code, Muse Code) or on this computer (a local model, the scripted stand-in) is never
   refused and never counted against a cap: its calls are not money per call. Nor is one on the free trial
   (`GIFT`): its calls are priced and kept, but they are ours to pay, and our service holds their limit.
3. **A refusal** (`refusal`) comes in plain words, before the call. It is given when:
   - the next call, at its estimate, would pass the project's monthly cap (this calendar month in
     UTC: the project's metered calls on the ledger, plus its calls still running);
   - it would pass the monthly cap over every project (the same month: every metered call on the
     ledger, the core's and the erased projects' too, plus every call still running). When it would
     pass both monthly caps, the reason names the one with less room left;
   - it would pass the per-turn cap;
   - a cap of the project's or the one over every project is set and the model's rate is unknown,
     because a call that cannot be priced cannot be held to a limit.

   A call passes every cap or none: they are read and its hold written in one transaction (rule 4).
4. **Reserve, then record.** A call's estimate is held while it runs, so two calls at once cannot
   both pass the last of a cap. The hold is a row (`spend_holds`), checked and written in one
   transaction, so a restart neither loses it nor counts it twice (ADR 0062). Leaving the hold writes
   the call's one ledger row and deletes the hold, together, however the call ended: answered,
   failed, or left mid-stream when its reader went away. The row's cost is
   - the engine's usage, priced (or the engine's own figure), when it reported usage;
   - else, when the call reached the provider (a chunk or usage arrived, or it answered), its
     estimate, labelled est. (`cost_estimated`): it was paid for, and no smaller figure is known;
   - else none: a call that never reached the provider cost nothing.

   What a project spent in a month is the sum of its metered rows that month, every row of them;
   none of it lives only in memory. A hold the last run left (the app closed mid-call) becomes its
   call's row at the next start (`Spend.recover`), stamped when the call was last heard from.
5. **A turn** is a chat or design turn's model calls together (`Budget`, passed by the turn). Any other
   call is a turn of its own: a draft's step, the report's composition, a twin's line, a routine's
   read.

6. **A kind of call may have a monthly limit of its own** (`OwnLimit`: the pictures drawn on the person's
   OpenAI key, ADR 0192), over every project and beside the caps. Its calls bring their own estimate
   (`guessed`), since a picture is not priced by its words. Several made side by side are held together
   before the first (`reserve`): the round passes every cap or none of it is made.

The caps are the project's (`spaces.spend_month_usd`, `spaces.spend_turn_usd`; absent means no cap),
and one over every project, the core included (the `settings` row `GLOBAL_CAP_KEY`; absent means none).
The core has no cap of its own.
"""

from __future__ import annotations

import json
import logging
import math
import threading
import time
import typing
from collections.abc import Callable, Iterable, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any, TypeVar

from athena import clock
from athena.clock import mint, parse_iso
from athena.codes import Said
from athena.contracts import (
    SPEND_CAP_MAX,
    EngineBilling,
    EngineId,
    GlobalSpend,
    LedgerRow,
    Phrase,
    ProjectsSpend,
    SpendCaps,
    SpendView,
    Surface,
    UnmeteredEngine,
)
from athena.engine import EngineError, Usage, exists
from athena.engine.cli import reporting
from athena.engine.manifest import MANIFESTS
from athena.engine.prices import estimate
from athena.errors import ApiError
from athena.ledger import Ledger, money_columns
from athena.store import ERASED_SPACE

if TYPE_CHECKING:
    import sqlite3

    from athena.engine import Engine
    from athena.store import Store

#: Engines paid per token on the person's own key, read from their manifests (ADR 0034); every other
#: engine is on the person's plan or on this computer.
METERED: frozenset[EngineId] = frozenset(i for i, m in MANIFESTS.items() if m.billing == "own_key")
#: Engines whose calls cost us and not the person: priced like a metered one, held to no limit of theirs, and
#: never added to their money (docs/features/trial.md).
GIFT: frozenset[EngineId] = frozenset(i for i, m in MANIFESTS.items() if m.billing == "gift")
#: Why an engine that is not metered is never held to a cap, by how its manifest bills (ADR 0083, 5).
UNMETERED_WHY: dict[EngineBilling, str] = {
    "plan": "It runs on your plan with the provider, not paid per call: it is never metered and never "
    "refused by a spending limit.",
    "gift": "It is a gift to you and costs you nothing: it is never metered and never refused by a "
    "spending limit.",
    "none": "It runs on this computer and nothing is billed: it is never metered and never refused by a "
    "spending limit.",
}
#: The `settings` row that holds the monthly cap over every project, in US dollars (ADR 0090, 4).
GLOBAL_CAP_KEY = "spend_month_usd"
CHARS_PER_TOKEN = 4
#: The reply an estimate reserves for when the engine names no `max_tokens`.
OUTPUT_TOKENS = 8192
_EPS = 1e-9
#: Every engine in the contract's order, for GET /spend's lists.
ENGINE_ORDER: tuple[EngineId, ...] = typing.get_args(EngineId)
_CAPS = {"month_usd": "spend_month_usd", "turn_usd": "spend_turn_usd"}
#: The error on the row of a call whose reader went away before it finished (a window closed, a turn
#: stopped). Its estimate is counted when it had reached the provider (ADR 0062).
LEFT = "The reply was left before it finished"
#: The error on the row a start writes for a call its last run left held (ADR 0062): one that had
#: reached the provider (its estimate counted), and one that had not (nothing counted).
CUT_OFF = "Athena stopped before this call ended"
UNANSWERED = "Athena stopped before this call was answered"
_T = TypeVar("_T")
log = logging.getLogger(__name__)


class SpendRefused(Exception):
    """A model call that was not made, because of a spending limit. `reason` is plain words; `code` says
    them to a window, for a limit whose words have one."""

    def __init__(self, reason: str, code: Phrase | None = None) -> None:
        super().__init__(reason)
        self.reason = reason
        self.code = code


@dataclass(frozen=True)
class Guess:
    """A call's estimate before it is made. `cost_usd` is None when the rate is unknown, or nothing is paid
    per call. A gift has one and is not `metered`."""

    model: str
    input_tokens: int
    output_tokens: int
    cost_usd: float | None
    metered: bool


@dataclass(frozen=True)
class OwnLimit:
    """A monthly limit of its own for the calls on these models, in every project together. By the model and
    not by the tag, which an erased project's rows lose. `refuse` words it, from what the call would cost at
    most and what the month spent and holds on such."""

    usd: float
    models: tuple[str, ...]
    refuse: Callable[[float, float], Said]


@dataclass
class Budget:
    """What one turn has spent so far (est.), against the per-turn cap. A reply in threads settles its calls
    from several threads at once (needs/threads.py), so what they add is added under one lock."""

    space_id: str
    spent_usd: float = 0.0
    #: What every call of the turn counted, paid per call or not (None: no figure), for a turn that
    #: ends before its rounds answer.
    cost_usd: float | None = None
    _adding: threading.Lock = field(default_factory=threading.Lock, repr=False, compare=False)


def money(usd: float) -> str:
    return f"${usd:,.2f}" if usd >= 0.01 or usd == 0 else f"${usd:.4f}"


def prompt_tokens(messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> int:
    """The input's tokens, estimated from its size: what is sent, `CHARS_PER_TOKEN` characters each."""
    size = len(json.dumps(messages, ensure_ascii=False)) + (
        len(json.dumps(tools, ensure_ascii=False)) if tools else 0
    )
    return math.ceil(size / CHARS_PER_TOKEN)


#: What one picture counts for in a call's estimate: the most an engine takes for one of the size she sends.
PICTURE_TOKENS = 1600


def guess(
    engine: Engine, messages: list[dict[str, Any]], tools: list[dict[str, Any]], pictures: int = 0
) -> Guess:
    """The call's estimate: input from the prompt, output from the engine's bound, the list's rate."""
    bound = getattr(engine, "max_tokens", None)
    output = bound if isinstance(bound, int) and bound > 0 else OUTPUT_TOKENS
    inp = prompt_tokens(messages, tools) + pictures * PICTURE_TOKENS
    metered = engine.id in METERED
    cost = estimate(engine.model, inp, output) if metered or engine.id in GIFT else None
    return Guess(engine.model, inp, output, cost, metered)


def refusal(
    caps: SpendCaps,
    guessed: Guess,
    *,
    month_spent: float,
    turn_spent: float,
    every_cap: float | None = None,
    every_spent: float = 0.0,
    what: str = "The next call",
) -> str | None:
    """Why the call may not be made, in plain words, or None when it may. Pure. `month_spent` is what
    the project spent and holds this month, `every_cap` the monthly cap over every project (None for
    none) and `every_spent` what every project spent and holds this month. `what` begins the sentence."""
    if not guessed.metered or (not caps and every_cap is None):
        return None
    cost = guessed.cost_usd
    if cost is None:
        limit = "this project has a spending limit" if caps else "there is a monthly limit over every project"
        return (
            f"Athena does not know what {guessed.model} costs, and {limit}, "
            "so she did not call it. Choose a model with a listed price, or clear the limit."
        )
    passed: list[tuple[float, str]] = []  # (the room left, the reason), the project's first
    month = caps.get("month_usd")
    if month is not None and month_spent + cost > month + _EPS:
        passed.append(
            (
                month - month_spent,
                f"{what} would cost up to {money(cost)} (est.) and pass this project's monthly "
                f"limit of {money(month)}: {money(month_spent)} is spent this month (est.). Nothing was "
                "called.",
            )
        )
    if every_cap is not None and every_spent + cost > every_cap + _EPS:
        passed.append(
            (
                every_cap - every_spent,
                f"{what} would cost up to {money(cost)} (est.) and pass the monthly limit over "
                f"every project of {money(every_cap)}: {money(every_spent)} is spent this month across "
                "every project (est.). Nothing was called.",
            )
        )
    if passed:  # both: the one with less room left; a tie names the project's
        return min(passed, key=lambda p: p[0])[1]
    turn = caps.get("turn_usd")
    if turn is not None and turn_spent + cost > turn + _EPS:
        spent = f": this turn has spent {money(turn_spent)} (est.)" if turn_spent else ""
        return (
            f"{what} would cost up to {money(cost)} (est.) and pass this project's limit of "
            f"{money(turn)} a turn{spent}. Nothing was called."
        )
    return None


def month_of(now: datetime) -> str:
    """The calendar month a time falls in, in UTC: `YYYY-MM`."""
    return now.astimezone(UTC).strftime("%Y-%m")


def month_range(month: str) -> tuple[str, str]:
    """A `YYYY-MM` month as the stamps it holds: from its first day (inclusive) to the next month's
    (exclusive). Ledger stamps are UTC ISO 8601 (`clock.iso`), so they compare as text in time order,
    and the range lets the ledger's index serve the month (ADR 0062)."""
    year, mon = int(month[:4]), int(month[5:7])
    after = f"{year + 1:04d}-01" if mon == 12 else f"{year:04d}-{mon + 1:02d}"
    return f"{month}-01", f"{after}-01"


@dataclass
class Hold:
    """One call's reservation, and what is known of the call so far. Pass the engine's answer through
    `watch` (or each item of it to `see`), and call `failed` for an error that was not raised. Leaving
    the `held` block writes the call's one ledger row and releases the hold: the call answered when
    the block ended without an error. Then `cost_usd` is what the call counted (None: no figure) and
    `row` is its ledger row."""

    space_id: str
    guessed: Guess
    turn: Budget | None
    held_usd: float
    surface: Surface
    engine: EngineId
    cost_estimated: bool
    tag: str | None = None
    effort: str = ""
    account: str | None = None  # the Claude account it runs on
    #: The hold's row in `spend_holds`; None when the call holds nothing (an engine not paid per call,
    #: or an unlisted rate).
    id: str | None = None
    started: float = field(default_factory=time.monotonic)
    #: A chunk or usage arrived: the call reached the provider, so it is paid for.
    reached: bool = False
    usage: Usage | None = None
    #: What the provider had reported by the time a call broke or was left (ADR NEXT-p).
    partial: Usage | None = None
    error: str | None = None
    ok: bool = False
    cost_usd: float | None = None
    row: LedgerRow | None = None
    _settled: bool = field(default=False, repr=False)
    _reach: Callable[[Hold], None] | None = field(default=None, repr=False)

    def see(self, item: object) -> None:
        """One item of the engine's answer: the call reached the provider (said on its hold's row the
        first time, so a restart knows), and a Usage is kept."""
        if not self.reached:
            self.reached = True
            if self._reach is not None:
                self._reach(self)
        if isinstance(item, Usage):
            self.usage = item

    def watch(self, answer: Iterable[_T]) -> Iterator[_T]:
        """The engine's answer, passed through `see`; what it reports on the way is kept too."""
        iterator = iter(answer)
        while True:
            with reporting(self._heard):
                try:
                    item = next(iterator)
                except StopIteration:
                    return
            self.see(item)
            yield item

    def _heard(self, usage: Usage) -> None:
        """A provider's count before the call ended: it reached the provider."""
        self.see(None)
        self.partial = usage

    def turned_away(self) -> None:
        """The provider answered that it did nothing, or was never reached: the call is not paid for,
        unless it is sent again (`see`)."""
        self.reached = False

    def failed(self, reason: str) -> None:
        """The call ended in an error that was not raised (an agent run reports it as a value)."""
        self.error = reason


def _caps_of(row: sqlite3.Row) -> SpendCaps:
    """The limits in a project's row; one that is not set is left out."""
    out: SpendCaps = {}
    for wire, column in _CAPS.items():
        if row[column] is not None:
            out[wire] = float(row[column])  # type: ignore[literal-required]
    return out


class Spend:
    """The project caps, what is spent against them, and the holds of the calls running now. Every
    figure is read from the store: a new `Spend` on the same file reports the same."""

    def __init__(self, store: Store) -> None:
        self._store = store
        self._ledger = Ledger(store)
        self._lock = threading.Lock()
        self._calls = 0
        #: Told of each call once its row is written (`Trial.after`). One that raises never fails the call.
        self.after: list[Callable[[Hold], None]] = []

    def calling(self) -> bool:
        """Whether any model is being asked now, for whatever part of her."""
        with self._lock:
            return self._calls > 0

    # --- the caps -----------------------------------------------------------------------------------

    def caps(self, space_id: str) -> SpendCaps:
        """The project's caps; {} for the core or a project with none."""
        if not space_id:
            return {}
        rows = self._store.query(
            "SELECT spend_month_usd, spend_turn_usd FROM spaces WHERE id = ?", (space_id,)
        )
        return _caps_of(rows[0]) if rows else {}

    def set_caps(self, space_id: str, body: dict[str, Any]) -> SpendView:
        """Sets the caps the body names (a number of US dollars, or null to clear), all or none."""
        if not space_id:
            raise ApiError("bad_request", "spending limits are set on a project, not on the core")
        if not self._store.query("SELECT 1 FROM spaces WHERE id = ?", (space_id,)):
            raise ApiError("unknown_ref", "no such project")
        unknown = sorted(set(body) - set(_CAPS))
        if unknown:
            raise ApiError(
                "bad_request", f"a project has no limit called {unknown[0]}; send month_usd or turn_usd"
            )
        if not body:
            raise ApiError(
                "bad_request", "send month_usd or turn_usd (a number of dollars, or null to clear)"
            )
        for wire, value in body.items():
            _check_cap(wire, value)
        with self._store.tx() as db:
            for wire, value in body.items():
                db.execute(
                    f"UPDATE spaces SET {_CAPS[wire]} = ? WHERE id = ?",
                    (None if value is None else round(float(value), 6), space_id),
                )
        return self.view(space_id)

    # --- the cap over every project (ADR 0083, 5) ---------------------------------------------------

    def global_cap(self) -> float | None:
        """The monthly cap over every project in US dollars, or None for none. A row that does not read
        as a number above $0 and at most SPEND_CAP_MAX reads as none, as Settings reads a row it does not
        know (GET /spend then shows no cap, so nothing refuses on a limit the person cannot see)."""
        rows = self._store.query("SELECT value FROM settings WHERE key = ?", (GLOBAL_CAP_KEY,))
        if not rows:
            return None
        try:
            cap = float(rows[0]["value"])
        except ValueError:
            return None
        return cap if math.isfinite(cap) and 0 < cap <= SPEND_CAP_MAX else None

    def set_global(self, body: dict[str, Any]) -> GlobalSpend:
        """POST /spend: `{month_usd}`, a number of US dollars, or null to clear the cap."""
        unknown = sorted(set(body) - {"month_usd"})
        if unknown:
            raise ApiError(
                "bad_request",
                f"the limit over every project has no setting called {unknown[0]}; send month_usd",
            )
        if not body:
            raise ApiError("bad_request", "send month_usd (a number of dollars, or null to clear)")
        value = body["month_usd"]
        _check_cap("month_usd", value)
        if value is None:
            self._store.run("DELETE FROM settings WHERE key = ?", (GLOBAL_CAP_KEY,))
        else:
            self._store.run(
                "INSERT INTO settings(key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (GLOBAL_CAP_KEY, repr(round(float(value), 6))),
            )
        return self.global_view()

    def spent_everywhere(
        self, month: str, engines: tuple[EngineId, ...] = tuple(METERED), models: tuple[str, ...] = ()
    ) -> float:
        """Every project's metered spend in `month` (est.): the core's and the erased projects' rows too;
        of these `engines`, and of these `models` alone when some are named.
        Read one project at a time through the ledger's `(space_id, ts)` index: the projects are walked
        on the index (each the least id after the last), then each one's month is a range on it."""
        rows = self._store.query(
            "WITH RECURSIVE ids(id) AS (SELECT MIN(space_id) FROM ledger UNION ALL"
            " SELECT (SELECT MIN(space_id) FROM ledger WHERE space_id > ids.id) FROM ids"
            " WHERE ids.id IS NOT NULL)"
            " SELECT COALESCE(SUM(l.cost_usd), 0) AS s FROM ids JOIN ledger AS l ON l.space_id = ids.id"
            f" WHERE l.ts >= ? AND l.ts < ? AND l.engine IN ({','.join('?' * len(engines))})"
            + (f" AND l.model IN ({','.join('?' * len(models))})" if models else ""),
            (*month_range(month), *engines, *models),
        )
        return float(rows[0]["s"])

    def on_own(self, engine: EngineId, models: tuple[str, ...], month: str) -> float:
        """What the month spent and holds (est.) on these models of this engine's, in any project: what an
        `OwnLimit` is held against."""
        rows = self._store.query(
            "SELECT COALESCE(SUM(usd), 0) AS s FROM spend_holds WHERE engine = ?"
            f" AND model IN ({','.join('?' * len(models))})",
            (engine, *models),
        )
        return self.spent_everywhere(month, (engine,), models) + float(rows[0]["s"])

    def holding_everywhere(self) -> float:
        """What every call running now holds (est.), in any project."""
        rows = self._store.query("SELECT COALESCE(SUM(usd), 0) AS s FROM spend_holds")
        return float(rows[0]["s"])

    def global_view(self, now: datetime | None = None) -> GlobalSpend:
        """GET /spend: this calendar month (UTC) over every project, the cap, and which engines it holds."""
        month = month_of(now or clock.now())
        out: GlobalSpend = {
            "month": month,
            "spent_usd": round(self.spent_everywhere(month), 6),
            "held_usd": round(self.holding_everywhere(), 6),
            "cost_estimated": True,
            "metered": [e for e in ENGINE_ORDER if e in METERED],
            "unmetered": [
                UnmeteredEngine(engine=e, why=UNMETERED_WHY[MANIFESTS[e].billing])
                for e in ENGINE_ORDER
                if e not in METERED and exists(e)
            ],
        }
        cap = self.global_cap()
        if cap is not None:
            out["month_usd"] = cap
        return out

    # --- what is spent ------------------------------------------------------------------------------

    def spent(self, space_id: str, month: str) -> float:
        """The project's metered spend in `month` (est.): every metered ledger row of the month, failed
        and abandoned calls too, priced from their usage or at their estimate (ADR 0062)."""
        metered = tuple(METERED)
        rows = self._store.query(
            "SELECT COALESCE(SUM(cost_usd), 0) AS s FROM ledger WHERE space_id = ? AND ts >= ? AND ts < ?"
            f" AND engine IN ({','.join('?' * len(metered))})",
            (space_id, *month_range(month), *metered),
        )
        return float(rows[0]["s"])

    def holding(self, space_id: str) -> float:
        """What the project's calls running now hold (est.): every hold, whatever month it began in,
        since each call's row lands in the month it ends."""
        rows = self._store.query(
            "SELECT COALESCE(SUM(usd), 0) AS s FROM spend_holds WHERE space_id = ?", (space_id,)
        )
        return float(rows[0]["s"])

    def view(self, space_id: str, now: datetime | None = None) -> SpendView:
        if not self._store.query("SELECT 1 FROM spaces WHERE id = ?", (space_id,)):
            raise ApiError("unknown_ref", "no such project")
        month = month_of(now or clock.now())
        held = self.holding(space_id)
        return {
            "space_id": space_id,
            "month": month,
            "spent_usd": round(self.spent(space_id, month), 6),
            "held_usd": round(held, 6),
            "cost_estimated": True,
            "caps": self.caps(space_id),
        }

    def projects_view(self, now: datetime | None = None) -> ProjectsSpend:
        """GET /spend/projects: every project's month in one read, each through the ledger's
        `(space_id, ts)` index."""
        month = month_of(now or clock.now())
        rows = self._store.query(
            f"SELECT s.sid AS space_id, s.spend_month_usd, s.spend_turn_usd, {money_columns()},"
            " (SELECT COALESCE(SUM(usd), 0) FROM spend_holds AS h WHERE h.space_id = s.sid) AS held"
            # its columns by name: a project has an engine of its own beside the ledger's
            " FROM (SELECT id AS sid, spend_month_usd, spend_turn_usd FROM spaces WHERE id != '') AS s"
            " LEFT JOIN ledger AS l ON l.space_id = s.sid AND l.ts >= ? AND l.ts < ?"
            " GROUP BY s.sid ORDER BY s.sid",
            month_range(month),
        )
        return {
            "month": month,
            "cost_estimated": True,
            "items": [
                {
                    "space_id": str(r["space_id"]),
                    "spent_usd": round(float(r["cost_usd"]), 6),
                    "held_usd": round(float(r["held"]), 6),
                    "caps": _caps_of(r),
                    "plan_calls": int(r["plan_calls"]),
                    "plan_usd": round(float(r["plan_usd"]), 6),
                }
                for r in rows
            ],
        }

    # --- before and after a call --------------------------------------------------------------------

    def _may(
        self,
        engine: EngineId,
        space_id: str,
        guessed: Guess,
        turn: Budget | None,
        limit: OwnLimit | None,
        what: str,
    ) -> None:
        """Raises SpendRefused when a cap says no to what `guessed` would cost. Asked inside the
        transaction that writes the hold."""
        month = month_of(clock.now())
        caps = self.caps(space_id)
        every = self.global_cap()
        reason = refusal(
            caps,
            guessed,
            month_spent=self.spent(space_id, month) + self.holding(space_id) if "month_usd" in caps else 0.0,
            turn_spent=turn.spent_usd if turn is not None else 0.0,
            every_cap=every,
            every_spent=self.spent_everywhere(month) + self.holding_everywhere()
            if every is not None
            else 0.0,
            what=what,
        )
        if reason is not None:
            raise SpendRefused(reason)
        if limit is not None:
            cost, spent = guessed.cost_usd or 0.0, self.on_own(engine, limit.models, month)
            if spent + cost > limit.usd + _EPS:
                why = limit.refuse(cost, spent)
                raise SpendRefused(why.text, why.code)

    def _take(
        self,
        db: sqlite3.Connection,
        engine: Engine,
        space_id: str,
        usd: float,
        surface: Surface,
        tag: str | None,
    ) -> str:
        """One call's hold, written: its id."""
        hold_id = mint("hold_")
        db.execute(
            "INSERT INTO spend_holds(id, space_id, usd, surface, engine, model, tag, created)"
            " VALUES (?,?,?,?,?,?,?,?)",
            (hold_id, space_id, usd, surface, engine.id, engine.model, tag, clock.iso(clock.now())),
        )
        return hold_id

    @contextmanager
    def reserve(
        self,
        engine: Engine,
        space_id: str,
        guesses: Sequence[Guess],
        *,
        surface: Surface,
        tag: str | None = None,
        limit: OwnLimit | None = None,
        what: str = "The next call",
    ) -> Iterator[list[str | None]]:
        """Holds a round of calls together before the first is made, or raises SpendRefused and holds none.
        Each call then takes its own (`held(reserved=...)`), and its end settles it as any other. One that
        was never made leaves no row. Every call of the round has ended before this block does."""
        ids: list[str | None] = [None] * len(guesses)
        if guesses and guesses[0].metered:
            costs = [g.cost_usd for g in guesses]
            known = [c for c in costs if c is not None]
            whole = replace(guesses[0], cost_usd=sum(known) if len(known) == len(costs) else None)
            with self._store.tx() as db:
                self._may(engine.id, space_id, whole, None, limit, what)
                ids = [self._take(db, engine, space_id, c, surface, tag) if c else None for c in costs]
        try:
            yield ids
        finally:
            for left in (i for i in ids if i is not None):
                self._store.run("DELETE FROM spend_holds WHERE id = ?", (left,))

    @contextmanager
    def held(
        self,
        engine: Engine,
        space_id: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
        turn: Budget | None = None,
        *,
        surface: Surface,
        tag: str | None = None,
        pictures: int = 0,
        guessed: Guess | None = None,
        limit: OwnLimit | None = None,
        reserved: str | None = None,
        what: str = "The next call",
    ) -> Iterator[Hold]:
        """Checks the call against the project's caps and the one over every project and holds its
        estimate while it runs, or raises
        SpendRefused before anything is called. Leaving the block writes the call's ledger row on
        `surface` (with `tag`, what it was for) and releases the hold, together (the module's rules).
        `guessed`: the call's own estimate, when its words do not tell it. `reserved`: the hold a round
        took for it, which passed the caps already."""
        guessed = guessed or guess(engine, messages, tools, pictures)
        amount = (guessed.cost_usd or 0.0) if guessed.metered else 0.0  # a gift holds nothing of theirs
        hold_id = reserved
        if guessed.metered and reserved is None:
            # The check and the hold are one transaction, so two calls at once (from this process or
            # another on the same file) cannot both take the last of a limit, the project's or the one
            # over every project. Nothing is held open across the call itself.
            with self._store.tx() as db:
                self._may(engine.id, space_id, guessed, turn, limit, what)
                if amount:
                    hold_id = self._take(db, engine, space_id, amount, surface, tag)
        from athena.usage.accounts import account_of  # the usage service reads what this one wrote

        hold = Hold(
            space_id,
            guessed,
            turn,
            amount,
            surface,
            engine.id,
            engine.cost_estimated,
            tag=tag,
            effort=str(getattr(engine, "effort", "")),
            account=account_of(self._store, engine),
            id=hold_id,
            _reach=self._reached if hold_id is not None else None,
        )
        with self._lock:
            self._calls += 1
        try:
            yield hold
            hold.ok = hold.error is None
        except GeneratorExit:  # the reader went away mid-stream: the row is still written
            hold.error = hold.error or LEFT
            raise
        except EngineError as e:
            hold.error = e.reason
            raise
        except BaseException as e:
            hold.error = hold.error or f"The call stopped ({type(e).__name__})"
            raise
        finally:
            with self._lock:
                self._calls -= 1
            self._settle(hold)

    def _reached(self, hold: Hold) -> None:
        """The call's first chunk or usage: kept on its hold, so a start after a crash counts it."""
        self._store.run(
            "UPDATE spend_holds SET reached = ? WHERE id = ? AND reached IS NULL",
            (clock.iso(clock.now()), hold.id),
        )

    def _filed(self, db: sqlite3.Connection, space_id: str) -> str:
        """Where a call's row is filed: its project, or `ERASED_SPACE` once the project was erased
        (ADR 0058), so an erased project's id is in no row."""
        if space_id and db.execute("SELECT 1 FROM spaces WHERE id = ?", (space_id,)).fetchone() is None:
            return ERASED_SPACE
        return space_id

    def _settle(self, hold: Hold) -> None:
        """Writes the call's one ledger row and deletes its hold, in one transaction (rule 4)."""
        if hold._settled:
            return
        hold._settled = True
        hold.usage = hold.usage or hold.partial
        cost = _cost(hold)
        with self._store.tx() as db:
            space_id = self._filed(db, hold.space_id)
            recovered = False
            if hold.id is not None:
                deleted = db.execute("DELETE FROM spend_holds WHERE id = ?", (hold.id,)).rowcount
                # A hold already gone while its project stands was settled by a later start
                # (`recover`), which wrote this call's row: it is never written twice. Erasing the
                # project deletes its holds too, and then the row is written, filed as erased.
                recovered = not deleted and space_id == hold.space_id
            if not recovered:
                hold.row = self._write(hold, space_id, cost)
        hold.cost_usd = cost
        if hold.turn is not None and cost is not None:
            with hold.turn._adding:
                hold.turn.cost_usd = (hold.turn.cost_usd or 0.0) + cost
                if hold.guessed.metered:
                    hold.turn.spent_usd += cost
        for hear in self.after:
            try:
                hear(hold)
            except Exception as e:
                log.warning("a call was booked, and who follows it was not told (%s)", type(e).__name__)

    def _write(self, hold: Hold, space_id: str, cost: float | None) -> LedgerRow:
        return self._ledger.record(
            surface=hold.surface,
            space_id=space_id,
            engine=hold.engine,
            model=hold.guessed.model,
            latency_ms=int((time.monotonic() - hold.started) * 1000),
            ok=hold.ok,
            input_tokens=hold.usage.input_tokens if hold.usage is not None else None,
            output_tokens=hold.usage.output_tokens if hold.usage is not None else None,
            cost_usd=cost,
            # the estimate stands in for usage never reported: an estimate, whatever the engine
            cost_estimated=hold.cost_estimated or (cost is not None and hold.usage is None),
            error=hold.error,
            tag=hold.tag,
            effort=hold.effort,
            account=hold.account,
            at=clock.iso(clock.now()),
        )

    def recover(self) -> int:
        """At start, before any call (`Daemon.open`): each hold the last run left behind (the app closed
        in the middle of a call) becomes that call's ledger row and goes, in one transaction. A call that
        had reached the provider counts its estimate (est.), stamped when its first chunk came; one that
        had not counts nothing. Answers how many there were (ADR 0062)."""
        with self._store.tx() as db:
            left = db.execute("SELECT * FROM spend_holds ORDER BY created, id").fetchall()
            for r in left:
                reached = r["reached"] is not None
                began, heard = parse_iso(r["created"]), parse_iso(r["reached"] or "")
                self._ledger.record(
                    surface=r["surface"],
                    space_id=self._filed(db, r["space_id"]),
                    engine=r["engine"],
                    model=r["model"],
                    # how long it ran before its first chunk: the last moment it was heard from
                    latency_ms=int((heard - began).total_seconds() * 1000) if began and heard else 0,
                    ok=False,
                    cost_usd=float(r["usd"]) if reached else None,
                    cost_estimated=reached,
                    error=CUT_OFF if reached else UNANSWERED,
                    tag=r["tag"],
                    at=r["reached"] or r["created"],
                )
                db.execute("DELETE FROM spend_holds WHERE id = ?", (r["id"],))
        return len(left)


def _check_cap(wire: str, value: object) -> None:
    """A cap as the wire sends it: a finite number of dollars above $0 and at most SPEND_CAP_MAX, or
    None (null) to clear it. A bool is not a number here."""
    if value is None:
        return
    if isinstance(value, bool) or not isinstance(value, int | float) or not math.isfinite(value):
        raise ApiError("bad_request", f"{wire} is a number of dollars, or null to clear it")
    if not 0 < value <= SPEND_CAP_MAX:
        raise ApiError("bad_request", f"{wire} is more than $0 and at most {money(SPEND_CAP_MAX)}")


def _cost(hold: Hold) -> float | None:
    """What a call counts: its usage priced (or the engine's own figure); else its estimate once it
    reached the provider on a metered engine; else nothing (ADR 0062)."""
    usage = hold.usage
    if usage is not None:
        if usage.cost_usd is not None:
            return usage.cost_usd
        # A plan-billed engine (Muse Code) is never priced from the list: no figure is not $0.
        if not hold.cost_estimated:
            return None
        return estimate(
            hold.guessed.model,
            usage.input_tokens,
            usage.output_tokens,
            cache_read=usage.cache_read_tokens,
            cache_write=usage.cache_write_tokens,
        )
    if (hold.ok or hold.reached) and (hold.guessed.metered or hold.engine in GIFT):
        return hold.guessed.cost_usd  # paid for, and no smaller figure is known
    return None

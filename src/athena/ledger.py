"""One row per model call. A row may carry a tag: what the call was for within its surface (a report
composition's layout marker, `layout:<asked|shape>:<key>`)."""

from __future__ import annotations

import sqlite3
import threading
from datetime import timedelta
from functools import reduce

from athena.clock import iso, now, now_iso
from athena.codes import sentence
from athena.contracts import (
    CORE,
    LEDGER_CALLED_STEPS,
    EngineId,
    LedgerBy,
    LedgerCalled,
    LedgerMonth,
    LedgerPage,
    LedgerPart,
    LedgerRow,
    LedgerTotals,
    Surface,
)
from athena.engine.manifest import MANIFESTS
from athena.store import ERASED_SPACE, Store


def _row(r: sqlite3.Row) -> LedgerRow:
    out: LedgerRow = {
        "id": r["id"],
        "ts": r["ts"],
        "surface": r["surface"],
        "space_id": r["space_id"],
        "engine": r["engine"],
        "model": r["model"],
        "cost_estimated": bool(r["cost_estimated"]),
        "latency_ms": r["latency_ms"],
        "ok": bool(r["ok"]),
    }
    if r["input_tokens"] is not None:
        out["input_tokens"] = r["input_tokens"]
    if r["output_tokens"] is not None:
        out["output_tokens"] = r["output_tokens"]
    if r["cost_usd"] is not None:
        out["cost_usd"] = float(r["cost_usd"])
    if r["error"] is not None:
        out["error"] = r["error"]
        if (code := sentence(r["error"])) is not None:
            out["error_code"] = code
    if r["tag"] is not None:
        out["tag"] = r["tag"]
    if r["effort"]:
        out["effort"] = r["effort"]
    if r["account"] is not None:
        out["account"] = r["account"]
    return out


def money_columns() -> str:
    """What a set of ledger rows came to, as SQL columns (`totals_of` reads them): money billed on the
    person's own keys (`spend.METERED`, what the monthly cap counts), the worth of plan use and what the free
    trial cost us stand apart (ADR NEXT-ae, 0205). A metered call with no price is counted as unpriced
    unless it failed before any answer, or was a check of a key, which spends nothing."""
    from athena.spend import METERED  # spend files its rows through this module

    def among(engines: list[EngineId]) -> str:  # engine ids, constants of the program
        return "engine IN (" + ",".join(f"'{e}'" for e in sorted(engines)) + ")"

    billed = among(list(METERED))
    plan = among([i for i, m in MANIFESTS.items() if m.billing == "plan"])
    free = among([i for i, m in MANIFESTS.items() if m.billing == "none"])
    gift = among([i for i, m in MANIFESTS.items() if m.billing == "gift"])
    return (
        "COUNT(*) AS calls,"
        f" COALESCE(SUM(CASE WHEN {billed} THEN cost_usd END), 0.0) AS cost_usd,"
        f" COALESCE(MAX({billed} AND cost_usd IS NOT NULL AND cost_estimated = 1), 0) AS cost_estimated,"
        f" COALESCE(SUM({billed} AND cost_usd IS NULL AND (input_tokens IS NOT NULL"
        " OR output_tokens IS NOT NULL OR (ok = 1 AND surface != 'probe'))), 0) AS unpriced,"
        f" COALESCE(SUM({plan}), 0) AS plan_calls,"
        f" COALESCE(SUM(CASE WHEN {plan} THEN cost_usd END), 0.0) AS plan_usd,"
        f" COALESCE(SUM({free}), 0) AS free_calls,"
        f" COALESCE(SUM({gift}), 0) AS gift_calls,"
        f" COALESCE(SUM(CASE WHEN {gift} THEN cost_usd END), 0.0) AS gift_usd"
    )


def totals_of(r: sqlite3.Row) -> LedgerTotals:
    out: LedgerTotals = {
        "calls": r["calls"],
        "cost_usd": float(r["cost_usd"]),
        "cost_estimated": bool(r["cost_estimated"]),
        "unpriced": r["unpriced"],
        "plan_calls": r["plan_calls"],
        "plan_usd": float(r["plan_usd"]),
        "free_calls": r["free_calls"],
    }
    if r["gift_calls"]:  # said only where there is a trial: most ledgers have none
        out["gift_calls"], out["gift_usd"] = r["gift_calls"], float(r["gift_usd"])
    return out


def added(a: LedgerTotals, b: LedgerTotals) -> LedgerTotals:
    out: LedgerTotals = {
        "calls": a["calls"] + b["calls"],
        "cost_usd": a["cost_usd"] + b["cost_usd"],
        "cost_estimated": a["cost_estimated"] or b["cost_estimated"],
        "unpriced": a["unpriced"] + b["unpriced"],
        "plan_calls": a["plan_calls"] + b["plan_calls"],
        "plan_usd": a["plan_usd"] + b["plan_usd"],
        "free_calls": a["free_calls"] + b["free_calls"],
    }
    if calls := a.get("gift_calls", 0) + b.get("gift_calls", 0):
        out["gift_calls"], out["gift_usd"] = calls, a.get("gift_usd", 0.0) + b.get("gift_usd", 0.0)
    return out


NOTHING: LedgerTotals = {
    "calls": 0,
    "cost_usd": 0.0,
    "cost_estimated": False,
    "unpriced": 0,
    "plan_calls": 0,
    "plan_usd": 0.0,
    "free_calls": 0,
}


#: One range of the index a project, as `usage.money` reads a month, so no older call is looked at.
_CALLED = """
WITH RECURSIVE s(id) AS (
  SELECT MIN(space_id) FROM ledger
  UNION ALL
  SELECT (SELECT MIN(space_id) FROM ledger WHERE space_id > s.id) FROM s WHERE s.id IS NOT NULL)
SELECT DISTINCT l.engine, CAST(strftime('%s', l.ts) AS INTEGER) / ? AS part FROM s CROSS JOIN ledger AS l
WHERE l.space_id = s.id AND l.ts >= ? ORDER BY l.engine, part
"""


class Ledger:
    def __init__(self, store: Store) -> None:
        self._store = store
        # What every call up to `_upto` came to: by month, and by month with what it was for or in which
        # project. A row is only ever added, and erasing a project changes only whose it was, so later pages
        # add up the calls since. Never kept in the store.
        self._summed: dict[str, LedgerTotals] = {}
        self._parts: dict[LedgerBy, dict[tuple[str, str], LedgerTotals]] = {"space": {}, "surface": {}}
        self._upto = 0
        self._summing = threading.Lock()

    def record(
        self,
        *,
        surface: Surface,
        space_id: str,
        engine: EngineId,
        model: str,
        latency_ms: int,
        ok: bool,
        input_tokens: int | None = None,
        output_tokens: int | None = None,
        cost_usd: float | None = None,
        cost_estimated: bool = False,
        error: str | None = None,
        tag: str | None = None,
        at: str | None = None,
        effort: str = "",
        account: str | None = None,
    ) -> LedgerRow:
        """`at` is the row's stamp (UTC ISO 8601, `clock.iso`); now when not given. `account` is the Claude
        account the call ran on (`usage.accounts.account_at`)."""
        with self._store.tx() as db:
            cur = db.execute(
                "INSERT INTO ledger(ts, surface, space_id, engine, model, input_tokens, output_tokens,"
                " cost_usd, cost_estimated, latency_ms, ok, error, tag, effort, account)"
                " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (
                    at or now_iso(),
                    surface,
                    space_id,
                    engine,
                    model,
                    input_tokens,
                    output_tokens,
                    cost_usd,
                    int(cost_estimated),
                    latency_ms,
                    int(ok),
                    error,
                    tag,
                    effort or None,
                    account,
                ),
            )
            row = db.execute("SELECT * FROM ledger WHERE id = ?", (cur.lastrowid,)).fetchone()
        return _row(row)

    def page(
        self,
        limit: int,
        space_id: str | None = None,
        months: int | None = None,
        by: LedgerBy | None = None,
        called: int | None = None,
    ) -> LedgerPage:
        """Newest first; totals over every row (one project's, when `space_id` is given), as
        `money_columns` counts them. With `months`, the same totals for each of the newest that many
        calendar months (UTC) that have calls, newest first (ADR 0083); and with `by`, over every project
        only, each of those months in its parts. With `called`, over every project too, when each engine was
        called in the last so many hours."""
        params: tuple[str, ...] = () if space_id is None else (space_id,)
        where = "" if space_id is None else " WHERE space_id = ?"
        rows = self._store.query(f"SELECT * FROM ledger{where} ORDER BY id DESC LIMIT ?", (*params, limit))
        out: LedgerPage
        if space_id is None:
            by_month = self._everything()
            out = {"rows": [_row(r) for r in rows], "totals": reduce(added, by_month.values(), NOTHING)}
            if months is not None:
                newest = sorted(by_month, reverse=True)[:months]
                out["months"] = [{"month": month, **by_month[month]} for month in newest]
                if by is not None:
                    out["by"] = self._in_parts(by, newest)
            if called is not None:
                out["called"] = self._called(called)
            return out
        total = self._store.query(f"SELECT {money_columns()} FROM ledger{where}", params)[0]
        out = {"rows": [_row(r) for r in rows], "totals": totals_of(total)}
        if months is not None:
            out["months"] = self._months(where, params, months)
        return out

    def _called(self, hours: int) -> list[LedgerCalled]:
        part = hours * 3600 // LEDGER_CALLED_STEPS
        since = iso(now() - timedelta(hours=hours))
        at: dict[EngineId, list[int]] = {}
        for r in self._store.query(_CALLED, (part, since)):
            at.setdefault(r["engine"], []).append(r["part"] * part)
        return [{"engine": engine, "at": moments} for engine, moments in at.items()]

    def _everything(self) -> dict[str, LedgerTotals]:
        """Every call's totals by month (UTC)."""
        with self._summing:
            newest = int(self._store.query("SELECT COALESCE(MAX(id), 0) AS n FROM ledger")[0]["n"])
            if newest != self._upto:
                rows = self._store.query(
                    f"SELECT substr(ts, 1, 7) AS month, space_id, surface, {money_columns()} FROM ledger"
                    " WHERE id > ? AND id <= ? GROUP BY month, space_id, surface",
                    (self._upto, newest),
                )
                for r in rows:
                    month, came_to = r["month"], totals_of(r)
                    self._summed[month] = added(self._summed.get(month, NOTHING), came_to)
                    for by, parts in self._parts.items():
                        part = (month, r["space_id"] if by == "space" else r["surface"])
                        parts[part] = added(parts.get(part, NOTHING), came_to)
                self._upto = newest
            return dict(self._summed)

    def months(self) -> list[str]:
        """The calendar months (UTC) that have calls, newest first."""
        return sorted(self._everything(), reverse=True)

    def _in_parts(self, by: LedgerBy, months: list[str]) -> list[LedgerPart]:
        """What `_everything` summed of these months in its parts. An erased project's calls are filed under
        `ERASED_SPACE` in the store; what was summed before that is told so too, whatever it was called."""
        with self._summing:
            found = [(month, key, came_to) for (month, key), came_to in self._parts[by].items()]
        there = {str(r["id"]) for r in self._store.query("SELECT id FROM spaces")} if by == "space" else set()
        out: dict[tuple[str, str], LedgerTotals] = {}
        for month, key, came_to in found:
            if by == "space" and key != CORE and key not in there:
                key = ERASED_SPACE
            out[month, key] = added(out.get((month, key), NOTHING), came_to)
        order = {month: n for n, month in enumerate(months)}
        parts = sorted((p for p in out if p[0] in order), key=lambda p: (order[p[0]], -out[p]["calls"], p[1]))
        return [{"month": month, "key": key, **out[month, key]} for month, key in parts]

    def _months(self, where: str, params: tuple[str, ...], months: int) -> list[LedgerMonth]:
        rows = self._store.query(
            f"SELECT substr(ts, 1, 7) AS month, {money_columns()} FROM ledger{where}"
            " GROUP BY month ORDER BY month DESC LIMIT ?",
            (*params, months),
        )
        return [{"month": r["month"], **totals_of(r)} for r in rows]

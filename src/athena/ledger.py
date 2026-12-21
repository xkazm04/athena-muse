"""One row per model call. A row may carry a tag: what the call was for within its surface (a report
composition's layout marker, `layout:<asked|shape>:<key>`)."""

from __future__ import annotations

import sqlite3

from athena.clock import now_iso
from athena.contracts import EngineId, LedgerMonth, LedgerPage, LedgerRow, Surface
from athena.store import Store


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
    if r["tag"] is not None:
        out["tag"] = r["tag"]
    return out


class Ledger:
    def __init__(self, store: Store) -> None:
        self._store = store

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
    ) -> LedgerRow:
        """`at` is the row's stamp (UTC ISO 8601, `clock.iso`); now when not given."""
        with self._store.tx() as db:
            cur = db.execute(
                "INSERT INTO ledger(ts, surface, space_id, engine, model, input_tokens, output_tokens,"
                " cost_usd, cost_estimated, latency_ms, ok, error, tag) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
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
                ),
            )
            row = db.execute("SELECT * FROM ledger WHERE id = ?", (cur.lastrowid,)).fetchone()
        return _row(row)

    def page(self, limit: int, space_id: str | None = None, months: int | None = None) -> LedgerPage:
        """Newest first; totals over every row (one project's, when `space_id` is given),
        `cost_estimated` true if any priced row is. With `months`, the same totals for each of the
        newest that many calendar months (UTC) that have calls, newest first (ADR 0083)."""
        params: tuple[str, ...] = () if space_id is None else (space_id,)
        where = "" if space_id is None else " WHERE space_id = ?"
        rows = self._store.query(f"SELECT * FROM ledger{where} ORDER BY id DESC LIMIT ?", (*params, limit))
        t = self._store.query(
            "SELECT COUNT(*) AS calls, COALESCE(SUM(cost_usd), 0.0) AS cost,"
            " COALESCE(MAX(CASE WHEN cost_usd IS NOT NULL AND cost_estimated = 1 THEN 1 ELSE 0 END), 0)"
            f" AS est FROM ledger{where}",
            params,
        )[0]
        out: LedgerPage = {
            "rows": [_row(r) for r in rows],
            "totals": {"calls": t["calls"], "cost_usd": float(t["cost"]), "cost_estimated": bool(t["est"])},
        }
        if months is not None:
            out["months"] = self._months(where, params, months)
        return out

    def _months(self, where: str, params: tuple[str, ...], months: int) -> list[LedgerMonth]:
        rows = self._store.query(
            "SELECT substr(ts, 1, 7) AS month, COUNT(*) AS calls, COALESCE(SUM(cost_usd), 0.0) AS cost,"
            " COALESCE(MAX(CASE WHEN cost_usd IS NOT NULL AND cost_estimated = 1 THEN 1 ELSE 0 END), 0)"
            f" AS est FROM ledger{where} GROUP BY month ORDER BY month DESC LIMIT ?",
            (*params, months),
        )
        return [
            {
                "month": r["month"],
                "calls": r["calls"],
                "cost_usd": float(r["cost"]),
                "cost_estimated": bool(r["est"]),
            }
            for r in rows
        ]

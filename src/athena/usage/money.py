"""What each provider's key cost this month (UTC), against the person's budget (ADR 0071).

Two figures, never added together:
- **Athena's own calls** (est.): the ledger's metered rows and the calls running now (ADR 0062), in every
  project and the core, an erased project's rows and a rehearsal's too, since they were paid for.
- **What the provider says** the whole organisation spent (`real`): other people's use and other programs'
  too, so it is not one key's spend. It needs an admin key (`admin_keys.py`, `costs.py`).

A failed read keeps the last good figures of this month and says why beside them; what is not known is left
out, never $0. A month nobody has read yet has no figure, whatever last month's was."""

from __future__ import annotations

import json
import math
import typing
from datetime import datetime, timedelta
from decimal import Decimal
from functools import cached_property
from pathlib import Path
from typing import TYPE_CHECKING, Any

import httpx

from athena import clock
from athena.clock import iso, parse_iso
from athena.connectors.seal import SealPort
from athena.contracts import EngineId, KeySource, UsageCostState, UsageKey, UsageProvider, UsageRealCost
from athena.keys import OS_SEALS, KeyStore
from athena.keys import PROVIDERS as MODEL_KEYS
from athena.spend import month_of, month_range
from athena.usage import costs
from athena.usage.admin_keys import ENV_NAMES, NAMES, AdminKeys, fault
from athena.usage.params import Params

if TYPE_CHECKING:
    import sqlite3

    from athena.app import Daemon
    from athena.store import Store

PROVIDERS: tuple[UsageProvider, ...] = typing.get_args(UsageProvider)
#: Whose key pays for each metered engine: the one place that says so. A test fails when a metered engine
#: (`spend.METERED`) is not here, since its spend would show under nobody.
PROVIDER_OF: dict[EngineId, UsageProvider] = {
    "muse": "meta",
    "claude_api": "anthropic",
    "openai_api": "openai",
}

#: Metered as well, and under no maker's budget: who only draws has a month's limit of its own
#: (`pictures_leonardo_month_max`), and its spend stands with its key (`GET /keys`).
DRAWN: frozenset[EngineId] = frozenset({"leonardo"})

#: The ledger's index starts with the project, so a month across all of them is one short range a project.
#: The recursion steps from one project id to the next through that index, so it finds the ids no project
#: row has (the core's, the erased) and reads no other month's rows. CROSS JOIN fixes the order.
_SPENT = """
WITH RECURSIVE s(id) AS (
  SELECT MIN(space_id) FROM ledger
  UNION ALL
  SELECT (SELECT MIN(space_id) FROM ledger WHERE space_id > s.id) FROM s WHERE s.id IS NOT NULL)
SELECT COALESCE(SUM(l.cost_usd), 0) AS usd,
  COALESCE(SUM(l.cost_usd IS NULL AND l.ok), 0) AS unpriced FROM s CROSS JOIN ledger AS l
WHERE l.space_id = s.id AND l.ts >= ? AND l.ts < ? AND l.engine IN ({})
"""


def source_id(provider: UsageProvider) -> str:
    return f"cost:{provider}"


def forecast(spent: float, now: datetime, after: timedelta) -> float | None:
    """The month's end at this month's rate so far; None in the first `after` of it, which say too little,
    or with nothing spent. Pure."""
    start, end = costs.bounds(month_of(now))
    if spent <= 0 or now - start < after:
        return None
    return spent / ((now - start) / (end - start))


def _body(row: sqlite3.Row | None) -> dict[str, Any]:
    """What a source row keeps besides its columns: the month its last good figures are of, when they were
    brought up to date, and when the provider may be asked again."""
    try:
        body = json.loads(row["body"]) if row is not None and row["body"] else {}
    except ValueError:
        return {}
    return body if isinstance(body, dict) else {}


class Money:
    def __init__(
        self,
        store: Store,
        params: Params,
        data_dir: Path | None,
        *,
        transport: httpx.BaseTransport | None = None,
        seal: SealPort | None = None,
    ) -> None:
        """`transport` and `seal` stand in for the network and the platform's seal (tests)."""
        self._store, self._params, self._data_dir = store, params, data_dir
        self._transport, self._seal = transport, seal

    # Made on first use: opening a daemon only to read rows must not touch the seal.
    @cached_property
    def _admin(self) -> AdminKeys:
        return AdminKeys(self._data_dir, seal=self._seal)

    @cached_property
    def _model_keys(self) -> KeyStore:
        return KeyStore(self._data_dir)

    # --- Athena's own calls ---------------------------------------------------------------------------

    def _spent(self, engines: tuple[EngineId, ...], month: str) -> tuple[float, int]:
        """What the month's calls cost, and how many answered at a price nobody knows."""
        if not engines:
            return 0.0, 0
        sql = _SPENT.format(",".join("?" * len(engines)))
        row = self._store.query(sql, (*month_range(month), *engines))[0]
        return float(row["usd"]), int(row["unpriced"])

    def _held(self, engines: tuple[EngineId, ...]) -> float:
        if not engines:
            return 0.0
        rows = self._store.query(
            "SELECT COALESCE(SUM(usd), 0) AS usd FROM spend_holds"
            f" WHERE engine IN ({','.join('?' * len(engines))})",
            engines,
        )
        return float(rows[0]["usd"])

    # --- the view -------------------------------------------------------------------------------------

    def view(self, daemon: Daemon, now: datetime | None = None) -> list[UsageKey]:
        """One entry per provider with a stored key, spend this month, a budget or an admin key."""
        now = now or clock.now()
        found = (self.key_for(daemon, p, now) for p in PROVIDERS)
        return [k for k in found if k is not None]

    def key_for(
        self, daemon: Daemon, provider: UsageProvider, now: datetime | None = None
    ) -> UsageKey | None:
        """The provider's entry in `view`; None when it would have none."""
        now = now or clock.now()
        month = month_of(now)
        engines = tuple(e for e, p in PROVIDER_OF.items() if p == provider)
        (spent, unpriced), held = self._spent(engines, month), self._held(engines)
        budget = self._params.budget(provider)
        # A key that is locked is still a key.
        keyed = any(p == provider and self._model_keys.source(p) != "absent" for p in MODEL_KEYS)
        if not (keyed or spent or unpriced or held or budget or self._admin.source(provider) != "absent"):
            return None
        out: UsageKey = {
            "provider": provider,
            "month": month,
            "spent_usd": round(spent, 6),
            "held_usd": round(held, 6),
            "cost_estimated": True,
            "real": self._real(daemon, provider, month),
        }
        if budget is not None:
            out["budget_usd"] = budget
            out["used_pct"] = round((spent + held) / budget * 100, 6)
        if unpriced:
            out["unpriced_calls"] = unpriced
        ahead = forecast(spent, now, timedelta(days=self._params.number("forecast_after_days")))
        if ahead is not None:
            out["forecast_usd"] = round(ahead, 6)
        return out

    def _source(self, provider: UsageProvider) -> sqlite3.Row | None:
        rows = self._store.query("SELECT * FROM usage_sources WHERE id = ?", (source_id(provider),))
        return rows[0] if rows else None

    def _standing(
        self, daemon: Daemon, provider: UsageProvider, row: sqlite3.Row | None
    ) -> tuple[UsageCostState | None, str]:
        """What stands in the way of a figure, and why; None when nothing does."""
        who = NAMES[provider]
        if provider not in ENV_NAMES:
            return "no_key", f"{who} has no cost report Athena can read"
        source = self._admin.source(provider)
        if source == "absent":
            return "no_key", f"Athena has no admin key for {who}, so she cannot ask what was spent in all"
        if daemon.settings.local_only():
            return "local_only", f"Local-only is on, so Athena does not ask {who} what was spent"
        if source == "locked":
            return "locked", f"The admin key's seal could not be read ({self._admin.locked(provider)})"
        if row is not None and row["error_kind"] is not None:
            return row["error_kind"], row["last_error"] or ""
        return None, ""

    def _real(self, daemon: Daemon, provider: UsageProvider, month: str) -> UsageRealCost:
        row = self._source(provider)
        body = _body(row)
        state, why = self._standing(daemon, provider, row)
        tried = row is not None and row["last_ok"] is not None
        # The figures are the admin key's: with none, there is nobody to say they still stand.
        known = tried and body.get("month") == month and state != "no_key"
        if state is None and not known:
            state, why = "unread", f"Athena has not read what {NAMES[provider]} says was spent this month"
        out: UsageRealCost = {"state": state or "ok", "tried": tried}
        if known:
            first, after = month_range(month)
            days = self._store.query(
                "SELECT usd FROM usage_costs WHERE provider = ? AND day >= ? AND day < ?",
                (provider, first, after),
            )
            out["usd"] = round(float(sum((Decimal(str(d["usd"])) for d in days), Decimal(0))), 6)
            if isinstance(body.get("refreshed"), str):
                out["refreshed"] = body["refreshed"]
        if why:
            out["reason"] = why
        return out

    # --- the provider's own figures -------------------------------------------------------------------

    def _due(self, row: sqlite3.Row | None, now: datetime, force: bool) -> bool:
        """A provider that asked to be left alone is, even when the person asks to look again."""
        until = parse_iso(str(_body(row).get("not_before", "")))
        if until is not None and now < until:
            return False
        checked = parse_iso(row["checked"] or "") if row is not None else None
        every = timedelta(minutes=self._params.number("cost_min"))
        # A stamp ahead of the clock (it was set back) says nothing about how old the figures are.
        return force or checked is None or not timedelta(0) <= now - checked < every

    def poll(self, daemon: Daemon, *, force: bool = False, now: datetime | None = None) -> bool:
        """Reads the cost reports that are due, for the providers with an admin key. Blocking. True when a
        figure, or what is said of it, changed. Never raises for a provider that failed: its `real` says
        why."""
        now = now or clock.now()
        changed = False
        for provider in ENV_NAMES:
            if daemon.settings.local_only():  # asked again each time: a read can take a while
                break
            key = self._admin.get(provider)
            if key is None or not self._due(self._source(provider), now, force):
                continue
            before = self._real(daemon, provider, month_of(now))
            self._read(provider, key, now)
            after = self._real(daemon, provider, month_of(now))
            changed = changed or any(before.get(k) != after.get(k) for k in ("state", "usd", "reason"))
        return changed

    def _read(self, provider: UsageProvider, key: str, now: datetime) -> None:
        try:
            unfit = fault(provider, key)  # a key from the environment was not looked at before
            if unfit is not None:
                raise costs.CostFault("refused", f"{ENV_NAMES[provider]} was not sent: {unfit}")
            report = costs.read(provider, key, now, transport=self._transport)
        except costs.CostFault as e:
            self._failed(provider, key, now, e)
        else:
            self._keep(provider, key, now, report)

    def _keep(self, provider: UsageProvider, key: str, now: datetime, report: costs.Report) -> None:
        first, after = month_range(report.month)
        refreshed = iso(report.refreshed)
        body = json.dumps({"month": report.month, "refreshed": refreshed})
        with self._store.tx() as db:
            if self._admin.get(provider) != key:
                return  # changed or cleared while the report was read: these are not its figures
            db.execute(
                "DELETE FROM usage_costs WHERE provider = ? AND day >= ? AND day < ?",
                (provider, first, after),
            )
            db.executemany(
                "INSERT INTO usage_costs(provider, day, usd, refreshed) VALUES (?,?,?,?)",
                [(provider, day, float(usd), refreshed) for day, usd in sorted(report.days.items())],
            )
            db.execute(
                "INSERT INTO usage_sources(id, last_ok, checked, body) VALUES (?,?,?,?)"
                " ON CONFLICT(id) DO UPDATE SET last_ok = excluded.last_ok, checked = excluded.checked,"
                " body = excluded.body, last_error = NULL, error_kind = NULL",
                (source_id(provider), iso(now), iso(now), body),
            )

    def _failed(self, provider: UsageProvider, key: str, now: datetime, e: costs.CostFault) -> None:
        """Says why beside the last good figures, which stay as they are."""
        with self._store.tx() as db:
            if self._admin.get(provider) != key:
                return
            body = _body(self._source(provider))
            body.pop("not_before", None)
            if e.wait_s is not None:
                body["not_before"] = iso(now + timedelta(seconds=math.ceil(e.wait_s)))
            db.execute(
                "INSERT INTO usage_sources(id, last_error, error_kind, checked, body) VALUES (?,?,?,?,?)"
                " ON CONFLICT(id) DO UPDATE SET last_error = excluded.last_error,"
                " error_kind = excluded.error_kind, checked = excluded.checked, body = excluded.body",
                (source_id(provider), e.words, e.kind, iso(now), json.dumps(body)),
            )

    # --- the admin keys -------------------------------------------------------------------------------

    def admin_source(self, provider: UsageProvider) -> KeySource:
        """Where the provider's admin key rests, in the words of a model key's (`KeyStore.source`)."""
        source = self._admin.source(provider)
        if source != "saved":
            return source
        kind = self._admin.seal_kind
        return "sealed" if kind in OS_SEALS else "memory" if kind == "memory" else "file"

    def set_admin_key(self, provider: str, key: object, report: costs.Report | None = None) -> None:
        """Seals the key. What an earlier one read goes: it may be another organisation's. `report` is what
        this one read as it was checked, so its figures stand at once."""
        known = self._admin.save(provider, key)
        self._forget(known)
        if report is not None and (kept := self._admin.get(known)) is not None:
            self._keep(known, kept, clock.now(), report)

    def clear_admin_key(self, provider: str) -> None:
        self._forget(self._admin.delete(provider))

    def _forget(self, provider: UsageProvider) -> None:
        with self._store.tx() as db:
            db.execute("DELETE FROM usage_costs WHERE provider = ?", (provider,))
            db.execute("DELETE FROM usage_sources WHERE id = ?", (source_id(provider),))

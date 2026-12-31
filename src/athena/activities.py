"""Who does what (ADR 0226): the calls of a time by the activity a person knows them as, and in each by the
model that did it.

The ledger files a call under a surface, one for each place in the program that asks a model. That is finer
than what a person would choose a model for, and `design` alone holds several activities that only the tag
tells apart. `activity_of` is the one place that says which is which; it is read from the row, so calls
from before this have an activity too."""

from __future__ import annotations

import json
import sqlite3
from collections import defaultdict
from datetime import timedelta
from statistics import median
from typing import TYPE_CHECKING, cast

from athena.clock import iso, now
from athena.contracts import ActivitiesPage, Activity, ActivityRow, Surface
from athena.ledger import added, money_columns, totals_of
from athena.spend import month_range
from athena.store import Store

if TYPE_CHECKING:
    from athena.app import Daemon

#: Without a month asked for: so many days back from now. On the first of a month that month says nothing yet.
DAYS = 30

OF_SURFACE: dict[Surface, Activity] = {
    "turn": "talk",
    "probe": "checks",
    "design": "plans",
    "rehearsal": "twins",
    "twin": "twins",
    "report": "reports",
    "routine": "routines",
    "replay": "checks",
    "run": "code",
    "stand": "pages",
    "page": "pages",
    "page_mend": "pages",
    "page_live": "pages",
    "page_read": "pages",
    "page_say": "pages",
    "page_carry": "pages",
    "page_says": "pages",
    "page_reread": "pages",
    "trade": "plans",
    "fill": "reading",
    "fill_read": "reading",
    "consult": "second",
    "reading_file": "reading",
    "reading": "reading",
    "journal": "reading",
    "tidy": "reading",
}
#: What a tag says against its surface, whichever that is.
OF_TAG: dict[str, Activity] = {
    "search": "search",
    "meeting": "talk",
    "swarm:plan": "code",
    "adopt:read": "reading",
    "idea:read": "reading",
    "buildup:words": "reading",
    "making-look": "pictures",
}
#: The same of a picture that was drawn. On a file the tag stands for one that was looked at.
DRAWN = "picture"


def activity_of(surface: str, tag: str | None) -> Activity:
    if tag == DRAWN and surface != "reading_file":
        return "pictures"
    return OF_TAG.get(tag or "") or OF_SURFACE[cast("Surface", surface)]


#: The ledger's index starts with the project: one short range of it for each, as in `usage.money`.
_PLACES = """
WITH RECURSIVE s(id) AS (
  SELECT MIN(space_id) FROM ledger
  UNION ALL
  SELECT (SELECT MIN(space_id) FROM ledger WHERE space_id > s.id) FROM s WHERE s.id IS NOT NULL)
"""


def _calls(store: Store, since: str, until: str, space_id: str | None) -> list[sqlite3.Row]:
    start, among = _PLACES, "s CROSS JOIN ledger AS l WHERE l.space_id = s.id"
    params: tuple[str, ...] = (since, until)
    if space_id is not None:
        start, among, params = "", "ledger AS l WHERE l.space_id = ?", (space_id, since, until)
    return store.query(
        f"{start} SELECT surface, tag, engine, model, {money_columns()},"
        " COALESCE(SUM(input_tokens), 0) AS read, COALESCE(SUM(output_tokens), 0) AS wrote,"
        " SUM(input_tokens IS NULL AND output_tokens IS NULL) AS untold, SUM(ok = 0) AS failed,"
        " json_group_array(latency_ms) FILTER (WHERE ok = 1) AS took"
        f" FROM {among} AND l.ts >= ? AND l.ts < ? GROUP BY surface, tag, engine, model",
        params,
    )


def page(daemon: Daemon, month: str | None = None, space_id: str | None = None) -> ActivitiesPage:
    """Every activity that had a call in that month (UTC), or in the last `DAYS` days, one row for each model
    that did some of it; one project's when `space_id` is given."""
    if month is None:
        here = now()
        since, until = iso(here - timedelta(days=DAYS)), iso(here + timedelta(days=1))
    else:
        since, until = month_range(month)
    rows: dict[tuple[Activity, str, str], ActivityRow] = {}
    waits: dict[tuple[Activity, str, str], list[int]] = defaultdict(list)
    for r in _calls(daemon.store, since, until, space_id):
        key = (activity_of(r["surface"], r["tag"]), r["engine"], r["model"])
        waits[key] += json.loads(r["took"])
        if (row := rows.get(key)) is None:
            rows[key] = {
                "activity": key[0],
                "engine": r["engine"],
                "model": r["model"],
                "took": totals_of(r),
                "input_tokens": r["read"],
                "output_tokens": r["wrote"],
                "untold": r["untold"],
                "failed": r["failed"],
            }
            continue
        row["took"] = added(row["took"], totals_of(r))
        row["input_tokens"] += r["read"]
        row["output_tokens"] += r["wrote"]
        row["untold"] += r["untold"]
        row["failed"] += r["failed"]
    for key, row in rows.items():
        if waits[key]:
            row["ms"] = round(median(waits[key]))
    out: ActivitiesPage = {
        "rows": [rows[key] for key in sorted(rows)],
        "months": daemon.ledger.months(),
    }
    if month is not None:
        out["month"] = month
    return out

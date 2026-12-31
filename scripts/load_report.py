"""How hard this computer worked, on one screen: memory, processors, runs at once, waiting, and what each
project got done (ADR 0217). It only reads, so Athena may run meanwhile.

    uv run python scripts/load_report.py --data <the app's data folder> [--hours 24]
"""

from __future__ import annotations

import argparse
import sqlite3
from collections import Counter
from collections.abc import Callable
from datetime import timedelta
from pathlib import Path

from athena import clock


def report(db: sqlite3.Connection, since: str, until: str) -> list[str]:
    span = (since, until)
    rows = db.execute("SELECT * FROM work_load WHERE at >= ? AND at < ? ORDER BY at", span).fetchall()
    out = [f"{since} to {until} (UTC)"]
    if not rows:
        return [*out, "Nothing was recorded in this time."]

    def share(name: str, fits: Callable[[float], bool]) -> str:
        known = [row[name] for row in rows if row[name] is not None]
        return f"{100 * sum(map(fits, known)) / len(known):>4.0f} %" if known else "unknown"

    def spread(name: str) -> str:
        known = sorted(row[name] for row in rows if row[name] is not None)
        if not known:
            return "unknown"
        return f"mean {sum(known) / len(known):.0f}, most {known[-1]:.0f}"

    hours = len(rows) / 60
    waited = sum(row["waited"] for row in rows)
    out += [
        f"Recorded: {len(rows)} minutes. A minute that is missing: asleep, or Athena was closed.",
        "",
        f"Memory              {spread('ram')} %",
        f"  under 60 %        {share('ram', lambda v: v < 60)}",
        f"  60 to 80 %        {share('ram', lambda v: 60 <= v <= 80)}",
        f"  over 80 %         {share('ram', lambda v: v > 80)}",
        f"  of the agents     {spread('agents_mb')} MB",
        f"Processors          {spread('cpu')} %",
        f"  over 80 %         {share('cpu', lambda v: v > 80)}",
        "",
        "Runs at once, share of the time",
    ]
    for n, count in sorted(Counter(row["runs"] for row in rows).items()):
        out.append(f"  {n:<18}{100 * count / len(rows):>4.0f} %")
    out += [f"Agents at once      {spread('agents')}", f"Waited for room     {waited} of {len(rows)} minutes"]
    # What is merged keeps no moment of its own, so a piece counts by when its run began.
    works = db.execute(
        "SELECT COALESCE(s.name, r.space_id) AS name, COUNT(*) AS begun, SUM(r.status = 'done') AS done,"
        " SUM(r.status = 'review') AS waits, SUM(r.status IN ('failed', 'stopped')) AS none"
        " FROM agent_runs r LEFT JOIN spaces s ON s.id = r.space_id WHERE r.started >= ? AND r.started < ?"
        " GROUP BY r.space_id ORDER BY begun DESC, name",
        span,
    ).fetchall()
    out += [
        "",
        f"{'Project':<26}{'runs':>6}{'an hour':>9}{'went in':>9}{'an hour':>9}{'waits':>7}{'none':>6}",
    ]
    for row in works:
        begun, done = row["begun"], row["done"]
        out.append(
            f"{row['name'][:25]:<26}{begun:>6}{begun / hours:>9.1f}{done:>9}{done / hours:>9.1f}"
            f"{row['waits']:>7}{row['none']:>6}"
        )
    return out if works else [*out, "No run began in this time."]


def main() -> None:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n\n")[0])
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--hours", type=float, default=24.0)
    parser.add_argument(
        "--until", default="", help="the end of the time, as 2026-12-31T22:00:00Z; now if not given"
    )
    asked = parser.parse_args()
    until = clock.parse_iso(asked.until) if asked.until else clock.now()
    found = asked.data / "athena.db"
    if until is None or not found.is_file():
        parser.error("there is no such data folder" if until else "--until is not a time")
    db = sqlite3.connect(f"{found.resolve().as_uri()}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    try:
        lines = report(db, clock.iso(until - timedelta(hours=asked.hours)), clock.iso(until))
    except sqlite3.OperationalError as e:  # an Athena from before this record
        parser.error(f"this data cannot be read: {e}")
    finally:
        db.close()
    print("\n".join(lines))


if __name__ == "__main__":
    main()

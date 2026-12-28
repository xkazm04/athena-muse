"""Has a real model write pages of her journal and say where projects stand (ADR NEXT-sp), out of a made-up
life, and prints what came, how it keeps to what was asked, how long it took and what it cost.

    uv run python scripts/portfolio_try.py --yes-real --n 3 --data <an empty folder> --out answers.json

Every page and every project is one real call on the person's own plan or key, so it starts only with
`--yes-real`, and makes at most 10. It goes by turns: the page of today, two projects, the page of the day
before, two projects; `--only pages` or `--only stands` keeps to one of them. The life is one of
`home_fixture.py`'s, written into the data folder: nobody's own words are ever sent."""

from __future__ import annotations

import argparse
import json
import sys
import time
from collections.abc import Sequence
from datetime import date, timedelta
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

import home_fixture

from athena.app import Daemon
from athena.engine import Engine
from athena.errors import ApiError
from athena.partner import day as days
from athena.portfolio import ask, journal, reader
from athena.usage.params import Params

MOST = 10  # calls of one run
#: The projects she is asked about, by turns; every life with projects has the first six.
PROJECTS = (
    "Flat in Vinohrady",
    "The studio's site",
    "Dinners",
    "Japan in May",
    "Thesis on river towns",
    "Choir bookings",
    "Allotment",
    "Letters to the council",
    "Learning Portuguese",
    "Family tree",
)


def asked(n: int, only: str, today: str, projects: dict[str, str]) -> list[tuple[str, str]]:
    """What is asked for, in order: ("page", a day) or ("stand", a project's name)."""
    pages = [("page", (date.fromisoformat(today) - timedelta(days=ago)).isoformat()) for ago in range(n)]
    stands = [("stand", name) for name in PROJECTS if name in projects]
    if only:
        return (pages if only == "pages" else stands)[:n]
    turns = [one for i, page in enumerate(pages) for one in (page, *stands[2 * i : 2 * i + 2])]
    return turns[:n]


def one(daemon: Daemon, engine: Engine, what: str, name: str, projects: dict[str, str]) -> dict[str, Any]:
    """One call: what came of it, or why nothing did."""
    (spent,) = daemon.store.query("SELECT COALESCE(MAX(id), 0) AS last FROM ledger")
    began = time.monotonic()
    out: dict[str, Any] = {"what": what, "of": name}
    try:
        if what == "page":
            page = journal.write_one(daemon, name, engine)["page"]
            lead = page.split("\n\n")[0]
            out |= {"page": page, "words": len(page.split()), "lead_words": len(lead.split())}
        else:
            space_id = projects[name]
            reader.read_one(daemon, space_id, engine)
            rows = daemon.store.query("SELECT body FROM project_readings WHERE space_id = ?", (space_id,))
            read = json.loads(rows[0]["body"])
            out |= {"category": read["category"], "stand": read["stand"], "letters": len(read["stand"])}
    except ApiError as e:
        out["failed"] = e.reason
    out["seconds"] = round(time.monotonic() - began, 1)
    rows = daemon.store.query("SELECT cost_usd FROM ledger WHERE id > ?", (spent["last"],))
    return {**out, "calls": len(rows), "usd": round(sum(r["cost_usd"] or 0.0 for r in rows), 4)}


def told(row: dict[str, Any]) -> str:
    head = f"--- {row['what']} of {row['of']}: {row['seconds']} s, ${row['usd']}"
    if "failed" in row:
        return f"{head}\nFailed: {row['failed']}"
    if row["what"] == "page":
        lead = f"{row['lead_words']} of them first (asked: {journal.LEAD_WORDS})"
        return f"{head}, {row['words']} words (asked: {journal.WORDS_ASKED}), {lead}\n{row['page']}"
    return (
        f"{head}, {row['letters']} letters (asked: {reader.STAND_ASKED})\n{row['category']}: {row['stand']}"
    )


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Have a real model write her pages and readings.")
    parser.add_argument("--yes-real", action="store_true", help="real calls, on your own plan or key")
    parser.add_argument("--n", type=int, default=3, help=f"how many calls, at most {MOST}")
    parser.add_argument("--only", choices=("pages", "stands"), default="")
    parser.add_argument("--life", choices=("month", "years"), default="month")
    parser.add_argument("--engine", default="claude_code", help="the engine Athena thinks with")
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    if not args.yes_real:
        print("Each page and project is a real call on your own plan or key. Start it again with --yes-real.")
        return 2
    if not 1 <= args.n <= MOST:
        print(f"One run makes 1 to {MOST} calls.")
        return 2
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    try:
        daemon = home_fixture.open_new(args.data)
    except home_fixture.Refused as e:
        print(e)
        return 2
    done: list[dict[str, Any]] = []
    try:
        ids = home_fixture.fill(daemon, args.life)
        projects = {name.removesuffix(f" {home_fixture.MARK}"): space_id for name, space_id in ids.items()}
        daemon.settings.set_engine(args.engine)
        for space_id in ids.values():  # its own is the scripted one, and that closes it to a page of another
            daemon.spaces.clear_engine(space_id)
        engine = ask.chosen(daemon, "")
        today = days.hours(Params(daemon.settings)).day(days.now())
        for what, name in asked(args.n, args.only, today, projects):
            done.append(one(daemon, engine, what, name, projects))
            print(told(done[-1]), flush=True)
            args.out.write_text(  # after each one: a run that is ended keeps what it paid for
                json.dumps(done, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
            )
    except ApiError as e:
        print(f"Nothing was asked: {e.reason}")
        return 1
    finally:
        daemon.settings.set_engine("scripted")  # whoever opens the folder later calls nobody with it
        daemon.store.close()
    calls, usd = sum(row["calls"] for row in done), sum(row["usd"] for row in done)
    print(f"--- {calls} calls, {sum(row['seconds'] for row in done):.0f} s, ${usd:.2f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

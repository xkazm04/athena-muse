"""Fill a seeded showcase folder (scripts/showcase_fixture.py) with the years of use a heavy person has, so
that what grows with use can be measured: hundreds of projects, thousands of needs, one very long
conversation, and the cards, receipts, records, memories and model calls that come with them.

Every row is a copy of a showcase row under a new id, or an invented line that says simulated. Rows are
written straight into the file, dated over the last two years, because making them through the daemon would
take hours. Only a folder the showcase made is filled, and only once.

    uv run python scripts/scale_fixture.py <data_dir> [--projects 500] [--needs 3000] [--long 5000]
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
import sqlite3
import sys
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from athena.store import Store

ID = re.compile(r"\b([a-z]{1,8}_)([0-9a-f]{12})\b")
#: What a project of the showcase is made of, copied with it. Its files stay the showcase's own.
COPIED = ("records", "reports", "buildups", "workspaces", "labs", "lab_rounds", "receipts", "operations")
MARK = "scale_fixture"
TOPICS = (
    "invoice", "garden", "release", "trip", "hiring", "budget", "kitchen", "thesis", "podcast", "archive",
    "festival", "translation", "workshop", "insurance", "studio", "marathon", "library", "roof", "school", "boat",
)  # fmt: skip
LINE = "Simulated: the plan for the {topic} says the next step is number {n}, and the last one was checked."
REPLY = (
    "Simulated: here is where the {topic} stands. Step {n} is done, two are left.\n\n"
    "- The first waits for an answer from the office.\n- The second needs the figures of last month.\n\n"
    "I would start with the figures, because the office reads them first."
)


def _iso(at: datetime) -> str:
    return at.isoformat(timespec="seconds").replace("+00:00", "Z")


def _insert(db: sqlite3.Connection, table: str, rows: Iterable[dict[str, Any]]) -> int:
    rows = list(rows)
    if rows:
        names = list(rows[0])
        db.executemany(
            f"INSERT INTO {table}({', '.join(names)}) VALUES ({', '.join('?' * len(names))})",
            [tuple(r[n] for n in names) for r in rows],
        )
    return len(rows)


def fill(
    path: Path, *, projects: int = 500, needs: int = 3000, long: int = 5000, seed: int = 7
) -> dict[str, int]:
    """Fills the store at `path`; answers how many rows each table gained."""
    rnd = random.Random(seed)
    now = datetime.now(UTC).replace(microsecond=0)
    store = Store(path)
    made: dict[str, int] = {}

    def past(days: float) -> str:
        return _iso(now - timedelta(days=rnd.random() * days))

    def mint(prefix: str) -> str:
        return f"{prefix}{rnd.getrandbits(48):012x}"

    def add(table: str, rows: Iterable[dict[str, Any]]) -> None:
        made[table] = made.get(table, 0) + _insert(store.db, table, rows)

    def talk(space: str, turns: int, days: float) -> list[dict[str, Any]]:
        """`turns` turns, the person's and hers by turns, oldest first."""
        out: list[dict[str, Any]] = []
        at = now - timedelta(days=days)
        step = timedelta(days=days) / (turns + 1)
        for n in range(turns):
            at += step
            hers = bool(n % 2)
            text = (REPLY if hers else LINE).format(topic=rnd.choice(TOPICS), n=n)
            parts = json.dumps([{"kind": "text", "text": text}]) if hers else None
            out.append(
                {
                    "id": mint("turn_"),
                    "space_id": space,
                    "role": "athena" if hers else "person",
                    "text": text,
                    "created": _iso(at),
                    "cost_usd": 0.004 if hers else None,
                    "parts": parts,
                    "duration_ms": 2400 if hers else None,
                }
            )
        return out

    with store.tx() as db:
        if db.execute("SELECT 1 FROM meta WHERE key = ?", (MARK,)).fetchone():
            raise ValueError("this folder is already filled")
        sources = [dict(r) for r in db.execute("SELECT * FROM spaces ORDER BY rowid")]
        if not sources or any("(simulated)" not in s["name"] for s in sources):
            raise ValueError("fill only a folder the showcase made")
        kept = {
            (s["id"], t): [dict(r) for r in db.execute(f"SELECT * FROM {t} WHERE space_id = ?", (s["id"],))]
            for s in sources
            for t in COPIED
        }
        ids: list[str] = []
        for n in range(projects):
            source = sources[n % len(sources)]
            salt = f"{seed}:{n}:"

            def fresh(m: re.Match[str], salt: str = salt) -> str:
                return m[1] + hashlib.sha256((salt + m[0]).encode()).hexdigest()[:12]

            def copied(row: dict[str, Any], fresh: Any = fresh) -> dict[str, Any]:
                return {k: ID.sub(fresh, v) if isinstance(v, str) else v for k, v in row.items()}

            space = copied(source)
            topic = TOPICS[n % len(TOPICS)]
            space |= {
                "name": f"{topic.capitalize()} {n + 1} (simulated)",
                "brief": f"Showcase project, simulated. Everything about the {topic}, year {2024 + n % 3}.",
                "created": past(720),
                "phase": "closed" if n % 9 == 8 else "delivered" if n % 9 == 7 else None,
                "hue": n * 37 % 360,
            }
            space["updated"] = max(space["created"], past(400))
            add("spaces", [space])
            ids.append(space["id"])
            for table in COPIED:
                rows = kept[(source["id"], table)]
                if table == "records" and n >= 60:  # every tenth or so keeps thousands, most keep dozens
                    rows = rows[:120]
                add(table, [copied(r) for r in rows])
            add("turns", talk(space["id"], long if n == 0 else rnd.randint(10, 90), rnd.uniform(5, 500)))
            resolved = [
                {
                    "id": mint("card_"),
                    "space_id": space["id"],
                    "action": "record_put",
                    "label": f"Keep step {i} of the {topic} (simulated)",
                    "args": json.dumps({"kind": "note", "text": LINE.format(topic=topic, n=i) * 4}),
                    "state": rnd.choice(("approved", "approved", "declined", "superseded")),
                    "created": past(600),
                    "resolved": past(300),
                }
                for i in range(20)
            ]
            waiting = [resolved.pop() | {"state": "waiting", "resolved": None}] if n % 12 == 0 else []
            add("cards", resolved)
            add("cards", waiting)
            add(
                "memory",
                [
                    {
                        "id": mint("mem_"),
                        "kind": "episode" if i % 3 else "fact",
                        "text": LINE.format(topic=rnd.choice(TOPICS), n=i),
                        "space_id": space["id"],
                        "created": past(600),
                        "by": "athena",
                    }
                    for i in range(40)
                ],
            )
            if n % 5 == 0:
                routine = mint("rtn_")
                add(
                    "routines",
                    [
                        {
                            "id": routine,
                            "space_id": space["id"],
                            "kind": "stats",
                            "name": f"Figures of the {topic}",
                            "cadence_s": 86400,
                            "ceiling_usd": 0.0,
                            "state": "paused",
                            "created": past(300),
                        }
                    ],
                )
                add(
                    "routine_runs",
                    [
                        {
                            "id": (run := mint("run_")),
                            "space_id": space["id"],
                            "routine_id": routine,
                            "started": (at := past(300)),
                            "ended": at,
                            "outcome": "ran",
                            "body": json.dumps(
                                {
                                    "id": run,
                                    "routine_id": routine,
                                    "started": at,
                                    "ended": at,
                                    "outcome": "ran",
                                }
                            ),
                        }
                        for _ in range(200)
                    ],
                )
        for n in range(needs):
            need = mint("spc_")
            days = rnd.random() * 80
            talked = talk(need, rnd.choice((2, 2, 4, 6, 10)), days)
            topic = TOPICS[n % len(TOPICS)]
            add(
                "spaces",
                [
                    {
                        "id": need,
                        "name": f"What about the {topic} {n + 1}? (simulated)",
                        "brief": f"Simulated. A question about the {topic}.",
                        "apps": "[]",
                        "hue": n % 360,
                        "created": talked[0]["created"],
                        "updated": talked[-1]["created"],
                        "life": "once",
                        "expires": _iso(now + timedelta(days=90)),
                    }
                ],
            )
            add("turns", talked)
        add("turns", talk("", 2000, 700))
        everywhere = [*ids, ""]
        add(
            "ledger",
            [
                {
                    "ts": ts,
                    "surface": "turn",
                    "space_id": rnd.choice(everywhere),
                    "engine": "claude_api",
                    "model": "claude-sonnet-5-6",
                    "input_tokens": rnd.randint(500, 20000),
                    "output_tokens": rnd.randint(50, 2000),
                    "cost_usd": rnd.random() / 20,
                    "cost_estimated": 1,
                    "latency_ms": rnd.randint(400, 9000),
                    "ok": 1,
                }
                for ts in sorted(past(700) for _ in range(projects * 120))
            ],
        )
        add(
            "receipts",
            [
                {
                    "id": mint("rcp_"),
                    "space_id": rnd.choice(everywhere),
                    "at": at,
                    "version": 1,
                    "actor": "person",
                    "action": "record_put",
                    "target": "note record",
                    "summary": "Simulated: a step was kept",
                    "idem_key": mint("card_"),
                    "outcome": "ok",
                }
                for at in sorted(past(700) for _ in range(projects * 40))
            ],
        )
        add(
            "memory",
            [
                {
                    "id": mint("mem_"),
                    "kind": "fact" if i % 2 else "episode",
                    "text": LINE.format(topic=rnd.choice(TOPICS), n=i),
                    "space_id": "",
                    "created": past(700),
                    "by": "person",
                }
                for i in range(4000)
            ],
        )
        for key, value in {"projects_max": 500, "need_keep_days": 90}.items():
            db.execute(
                "INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)",
                (f"usage.{key}", json.dumps(value)),
            )
        db.execute("INSERT INTO meta(key, value) VALUES (?, ?)", (MARK, str(projects)))
    store.close()
    return made


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n\n", 1)[0])
    parser.add_argument("data_dir", type=Path)
    parser.add_argument("--projects", type=int, default=500)
    parser.add_argument("--needs", type=int, default=3000)
    parser.add_argument("--long", type=int, default=5000, help="turns of the longest conversation")
    args = parser.parse_args(argv)
    try:
        made = fill(args.data_dir / "athena.db", projects=args.projects, needs=args.needs, long=args.long)
    except ValueError as e:
        print(e, file=sys.stderr)
        return 2
    print(json.dumps({"scale": made}))
    return 0


if __name__ == "__main__":
    sys.exit(main())

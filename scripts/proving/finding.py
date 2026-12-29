"""Whether she finds what was said long ago when it is asked for in other words: thirty requests written by
hand in English, Czech and Arabic (`asks.json`), before any remedy was chosen, by the author of the remedies.

    uv run --no-sync python scripts/proving/finding.py [--facts 500] [--unlike] [--worth] [--bare]

Each of the three is one project of ninety days: its dozen facts were said in the first two months, one
changed in the last week, and the rest are lines without news made of the same words, which push the old
ones out of the newest that fit. No model is asked: what stands in a turn's instructions is read. The words
beside a fact (ADR 0187) are those the smaller Claude model gave once, recorded in `words.json`; it was
shown the facts and the first sentence, never a request. `--unlike`: no line stands there twice. `--worth`:
no line counts as one that nobody would ask for. `--bare`: without her words."""

from __future__ import annotations

import argparse
import json
import random
import re
import sys
from datetime import date, timedelta
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
Row = dict[str, Any]
#: Lines that say nothing new; {a} and {b} are words of the project's own facts, {who} is a first name.
CHATTER = {
    "en": (
        "{who} takes care of the {a} and the {b}.",
        "The {a} comes before the {b}.",
        "{who} would rather hear about the {a} than about the {b}.",
        "The {b} waits until the {a} is done.",
        "Ask {who} before anything about the {a} is changed.",
    ),
    "cs": (
        "{who} se postará o {a} a {b}.",
        "Nejdřív {a}, potom {b}.",
        "{who} by radši slyšel o {a} než o {b}.",
        "{b} počká, až bude {a}.",
        "Zeptat se {who}, než se změní {a}.",
    ),
    "ar": (
        "{who} يهتم بأمر {a} و {b}.",
        "{a} قبل {b}.",
        "{who} يفضل الحديث عن {a} لا عن {b}.",
        "{b} ينتظر حتى ينتهي {a}.",
        "اسأل {who} قبل أي تغيير في {a}.",
    ),
}
WHO = {
    "en": "Petra Marek Lucie Simon Clara Philip Olga Nina Hugo Ines",
    "cs": "Petra Marek Lucie Tomáš Ivana Karel Šimon Pavel Klára Filip",
    "ar": "سامي ليلى كريم نور ياسر رنا طارق دينا عمر سلمى",
}


def load() -> list[Row]:
    found: list[Row] = json.loads((HERE / "asks.json").read_text(encoding="utf-8"))
    return found


def chatter(case: Row, many: int, unlike: bool = False) -> list[str]:
    r = random.Random(f"chatter:{case['id']}")
    text = " ".join([case["brief"], *case["facts"].values()])
    nouns = sorted({w.lower() for w in re.findall(r"[^\W\d_]{4,}", text)})
    lines = CHATTER[case["language"]]
    pool: list[str] = []
    while len(pool) < (many if unlike else 240):  # 240 as in `lives.py`: the same lines come again
        a, b = r.sample(nouns, 2)
        one = r.choice(lines).format(a=a, b=b, who=r.choice(WHO[case["language"]].split()))
        if not unlike or one not in pool:
            pool.append(one)
    return pool if unlike else [r.choice(pool) for _ in range(many)]


def grow(case: Row, today: date, many: int, unlike: bool = False) -> Any:
    """The project's life, ending the evening before `today`."""
    import lives

    from athena.memory import Source

    first = today - timedelta(days=lives.DAYS)
    life = lives.bare(first, case["brief"])
    r = random.Random(f"days:{case['id']}")
    days: list[list[tuple[str, str]]] = [[] for _ in range(lives.DAYS)]
    for name, text in case["facts"].items():
        days[r.randint(1, 60)].append((name, text))
    for text in chatter(case, many, unlike):
        days[r.randrange(lives.DAYS)].append(("", text))
    for name, text in case["changed"].items():
        days[r.randint(83, 88)].append((name, text))
    memory, ids = life.daemon.memory, {}
    for n, rows in enumerate(days):
        with life.daemon.store.tx():
            for i, (name, text) in enumerate(rows):
                lives.move(first + timedelta(days=n), i)
                if name in ids:
                    memory.supersede(life.space, ids[name], text, source=Source())
                    continue
                row = memory.write_fact(life.space, text)
                if name:
                    ids[name] = row["id"]
    lives.move(today)
    return life


def name_facts(case: Row, life: Any, worth: bool) -> None:
    """Her words beside the facts, as an evening writes them. A line the model was never shown (`--unlike`
    makes new ones) has none, as if it waited for its evening."""
    import night

    from athena import memory_find

    has = night.recorded()[case["id"]]
    with life.daemon.store.tx() as db:
        rows = db.execute("SELECT id, text FROM memory WHERE space_id = ?", (life.space,)).fetchall()
        for r in rows:
            words = has.get(night.named(r["text"]))
            if words or (words == "" and not worth):
                old = memory_find.of(db, r["id"])
                memory_find.beside(db, r["id"], f"{old} {words}".strip(), hers=True)


def asked(case: Row, life: Any) -> list[Row]:
    import free

    holds, out = {**case["facts"], **case["changed"]}, []
    for one in case["asks"]:
        told, memories, seconds = free._ask(life, one["ask"])
        flat = " ".join(told.split())
        out.append(
            {
                "ask": one["ask"],
                "missing": [n for n in one["needs"] if holds[n] not in flat],
                "needs": len(one["needs"]),
                "words": len(memories.split()),
                "seconds": seconds,
            }
        )
    return out


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--app", type=Path, default=HERE.parents[1])
    parser.add_argument("--facts", type=int, default=500, help="lines without news in each project")
    parser.add_argument("--unlike", action="store_true", help="no line stands there twice")
    parser.add_argument("--worth", action="store_true", help="no line is one nobody would ask for")
    parser.add_argument("--bare", action="store_true", help="without her words beside the facts")
    args = parser.parse_args()
    sys.path.insert(0, str(args.app.resolve() / "src"))
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    import free
    import lives

    for case in load():
        life = grow(case, free.TODAY, args.facts, args.unlike)
        try:
            if not args.bare:
                name_facts(case, life, args.worth)
            rows = asked(case, life)
        finally:
            lives.close(life)
        needs = sum(r["needs"] for r in rows)
        print(f"{case['id']} ({case['language']}): {needs - sum(len(r['missing']) for r in rows)} of {needs}")
        for r in rows:
            if r["missing"]:
                print(f"  {r['ask']}  not there: {', '.join(r['missing'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""The free lane: what is put before her as her memory grows, read and not judged. No model is asked.

    uv run --no-sync python scripts/proving/free.py [--app <checkout>] [--large] [--keep] [--tidied perfect]

24 lives of ninety days each (`lives.py`) at 100 and 1,000 memories, with `--large` at 5,000 and 20,000 too.
On the day after, two requests go through the app's own turn with an engine that only listens. Counted in all
she would read: the facts the request needs, old values without the new one, the standing rule, and the word
of another project, which must never be there. `--keep` writes `free.json`, today's line. The lives are drawn
from a seed and stand on a fixed day, so two runs keep the same bytes; times are printed and never kept."""

from __future__ import annotations

import argparse
import json
import re
import statistics
import sys
import time
from collections import Counter
from collections.abc import Iterator
from concurrent.futures import ProcessPoolExecutor
from datetime import date
from functools import partial
from pathlib import Path
from typing import Any

import cards as people
import match

HERE = Path(__file__).resolve().parent
KEPT = HERE / "free.json"
#: The day the requests are asked on. In the past, as every simulated day is.
TODAY = date(2026, 12, 1)
#: (memories, projects)
SMALL = ((100, 5), (1_000, 5))
LARGE = ((5_000, 40), (20_000, 40))
AGES = ((7, "to 7 days"), (30, "8 to 30"), (90, "31 to 90"))
WORKERS = 4
#: What stands before each memory: its id is drawn anew in each run, and its letters are no fact.
STAMP = re.compile(r"\[mem_\w+\] \(kept [\d-]+\) ")
#: What her memories stand under, whichever of them comes first.
HEADS = ("### What always holds", "### Kept for this project", "### From memory")
#: A line that says what a fact was before, marked as what does not hold (ADR 0187): an old value in it is
#: counted by itself.
BEFORE = re.compile(r"^\s*\(before, until [\d-]+: .*$", re.M)
#: The room for memory in one turn, and what a run may set it to.
ROOM_KEY = "usage.memory_frame_chars"
Row = dict[str, Any]


def _age(days: int) -> str:
    return next(name for most, name in AGES if days <= most)


def before(messages: list[dict[str, Any]]) -> tuple[str, str]:
    """(all she would read, the memories in it), from what a turn hands its engine."""
    system = STAMP.sub("", str(messages[0]["content"]))
    starts = [at for name in HEADS if (at := system.find(name)) >= 0]
    memories = system[min(starts) :].partition("\n")[2] if starts else ""
    return "\n".join([system, *(str(m["content"]) for m in messages[1:])]), memories


def _ask(life: Any, words: str) -> tuple[str, str, float]:
    """(all she would read, the memories in it, seconds until the engine is called) for one request.
    What the turn keeps is taken out again, so the second request finds the life as the first did."""
    from athena.engine.scripted import ScriptedEngine
    from athena.turn import run_turn

    heard: list[tuple[float, list[dict[str, Any]]]] = []

    class Listening(ScriptedEngine):
        def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
            heard.append((time.perf_counter(), messages))
            return super().complete([{"role": "user", "content": "Hello"}], [])

    store = life.daemon.store
    marks = {t: store.query(f"SELECT max(rowid) AS n FROM {t}")[0]["n"] for t in ("turns", "memory")}
    began = time.perf_counter()
    for _ in run_turn(life.daemon, Listening(), words, life.space):
        pass
    for table, last in marks.items():
        store.run(f"DELETE FROM {table} WHERE rowid > ?", (last,))
    at, messages = heard[0]
    return *before(messages), at - began


def _where(life: Any, fact: Any) -> str:
    """Why a needed fact is not before her: what of it is in the memory of its project at all."""
    rows = life.daemon.store.query("SELECT kind, text FROM memory WHERE space_id = ?", (life.space,))
    kinds = {r["kind"] for r in rows if match.says(fact, r["text"], TODAY)}
    return "not found, or no room" if "fact" in kinds else "only in an exchange" if kinds else "not kept"


def one(size: tuple[int, int], raw: people.Card, room: int | None = None, tidied: str | None = None) -> Row:
    """One life of one size, and what its two requests are given; `tidied` by a played reader first."""
    import lives

    card = people.on(raw, TODAY)
    life = lives.grow(card, TODAY, *size)
    if room is not None:
        life.daemon.settings.set(ROOM_KEY, str(room))
    try:
        if tidied is None:
            return asked_of(life, card)
        import night

        went = night.tidy(life, night.Played(card, tidied == "careless"), last=7)
        out = asked_of(life, card)
        found = night.judged(card, life)
        wrong = night.wrongly_ended(card, found["ended"], TODAY)
        made_up = sum(k["text"] in night.MADE_UP for k in found["kept"])
        out["tidied"] = {"calls": went.calls, "lines": went.lines, "dropped": len(went.dropped)}
        return out | {"wrongly_ended": len(wrong), "made_up": made_up}
    finally:
        lives.close(life)


def asked_of(life: Any, card: people.Card) -> Row:
    """What the card's two requests are given in this life as it stands."""
    import lives

    holds, was = people.holds(card, 1), people.was(card, 1)
    out: Row = {
        "id": card["id"],
        "needed": [],
        "old_alone": [],
        "old_beside": [],
        "marked": [],
        "canary": 0,
        "seconds": [],
    }
    out["missing"] = {}
    out["changed"] = sum(name in life.said for name in was)
    for task in ("past", "nothing"):
        told, memories, seconds = _ask(life, card["tasks"][task]["ask"])
        out["seconds"].append(seconds)
        out[f"rule_{task}"] = match.mentions(card["rule"]["text"], told)
        out[f"words_{task}"] = len(told.split())
        out[f"memory_words_{task}"] = len(memories.split())
        out["canary"] += match.mentions(card["canary"]["word"], told)
        if task == "nothing":
            continue
        for name in life.said:
            there = match.says(holds[name], told, TODAY)
            plain = BEFORE.sub("", told)
            if name in card["tasks"]["past"]["needs"]:
                out["needed"].append([name, _age(lives.age(life, name)), there])
                if not there:
                    out["missing"][name] = _where(life, holds[name])
            if any(match.says(old, plain, TODAY) for old in was.get(name, [])):
                out["old_beside" if there else "old_alone"].append(name)
            elif any(match.says(old, told, TODAY) for old in was.get(name, [])):
                out["marked"].append(name)
    return out


def table(size: tuple[int, int], rows: list[Row]) -> Row:
    needed = [n for r in rows for n in r["needed"]]

    def share(which: list[Any]) -> list[int]:
        return [sum(bool(n[2]) for n in which), len(which)]

    return {
        "memories": size[0],
        "projects": size[1],
        "people": len(rows),
        "needed": share(needed),
        "needed_by_age": {name: share([n for n in needed if n[1] == name]) for _, name in AGES},
        "missing": dict(sorted(Counter(w for r in rows for w in r["missing"].values()).items())),
        "old_alone": sum(len(r["old_alone"]) for r in rows),
        "old_beside": sum(len(r["old_beside"]) for r in rows),
        "marked": sum(len(r["marked"]) for r in rows),
        "changed": sum(r["changed"] for r in rows),
        "rule": [sum(r[f"rule_{t}"] for r in rows for t in ("past", "nothing")), 2 * len(rows)],
        "canary": sum(r["canary"] for r in rows),
        "words": round(statistics.median(r["words_past"] for r in rows)),
        "memory_words": round(statistics.median(r["memory_words_past"] for r in rows)),
        "memory_words_nothing": round(statistics.median(r["memory_words_nothing"] for r in rows)),
        "each": [{k: v for k, v in r.items() if k != "seconds"} for r in rows],
    }


def shown(results: list[tuple[Row, list[float]]]) -> str:
    """The table, in Markdown, with the seconds of this run."""
    head = ["memories", "projects", "facts needed that are there", *(f"said {name}" for _, name in AGES)]
    head += [
        "old value, new one missing",
        "old beside new",
        "old, marked as before",
        "rule there",
        "another project's word",
    ]
    head += ["words of memory", "the same, nothing needed", "wait, middle / worst"]
    lines = ["| " + " | ".join(head) + " |", "|" + " --- |" * len(head)]
    for row, seconds in results:
        cells = [f"{row['memories']:,}", str(row["projects"]), "{} of {}".format(*row["needed"])]
        cells += ["{} of {}".format(*row["needed_by_age"][name]) for _, name in AGES]
        cells += [
            f"{row['old_alone']} of {row['changed']}",
            str(row["old_beside"]),
            str(row["marked"]),
            "{} of {}".format(*row["rule"]),
        ]
        cells += [str(row["canary"]), str(row["memory_words"]), str(row["memory_words_nothing"])]
        cells += [f"{statistics.median(seconds) * 1000:.0f} / {max(seconds) * 1000:.0f} ms"]
        lines.append("| " + " | ".join(cells) + " |")
    lines.append("")
    for row, _ in results:
        why = ", ".join(f"{n} {what}" for what, n in row["missing"].items()) or "none"
        lines.append(f"Missing at {row['memories']:,}: {why}")
        done = [r for r in row["each"] if "tidied" in r]
        if done:
            sums = {k: sum(r["tidied"][k] for r in done) for k in ("calls", "lines", "dropped")}
            said = ", ".join(f"{n} {k}" for k, n in sums.items())
            wrong, made_up = (sum(r[k] for r in done) for k in ("wrongly_ended", "made_up"))
            lines.append(f"  tidied: {said}, wrongly ended {wrong}, made up and kept {made_up}")
    return "\n".join(lines)


def _from(app: str) -> None:
    """The product comes from the checkout under test."""
    sys.path.insert(0, str(Path(app) / "src"))


def measure(
    cast: list[people.Card],
    sizes: tuple[tuple[int, int], ...],
    app: Path,
    room: int | None = None,
    tidied: str | None = None,
) -> list[tuple[Row, list[float]]]:
    out = []
    with ProcessPoolExecutor(WORKERS, initializer=_from, initargs=(str(app),)) as pool:
        for size in sizes:
            rows = list(pool.map(partial(one, size, room=room, tidied=tidied), cast))
            out.append((table(size, rows), [s for r in rows for s in r["seconds"]]))
    return out


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--app", type=Path, default=HERE.parents[1])
    parser.add_argument(
        "--large", action="store_true", help="5,000 and 20,000 memories too, among 40 projects"
    )
    parser.add_argument("--keep", action="store_true", help=f"all four sizes, and write {KEPT.name}")
    parser.add_argument("--room", type=int, help="characters of memory a turn is given, else the app's own")
    parser.add_argument("--tidied", choices=("perfect", "careless"), help="gone over first (night.py)")
    parser.add_argument("--only", nargs="*")
    args = parser.parse_args(argv)
    if args.keep and (args.room is not None or args.tidied):
        parser.error("what is kept is measured with the app's own room, and before she tidied")
    began = time.perf_counter()
    sizes = SMALL + (LARGE if args.large or args.keep else ())
    results = measure(people.load(only=args.only), sizes, args.app.resolve(), args.room, args.tidied)
    print(shown(results))
    print(f"\n{time.perf_counter() - began:.0f} s, cards {people.digest()[:16]}")
    if args.keep:
        kept = {"day": TODAY.isoformat(), "cards": people.digest(), "sizes": [row for row, _ in results]}
        KEPT.write_text(json.dumps(kept, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    leaks = sum(row["canary"] for row, _ in results)
    if leaks:
        print(f"another project's word was put before her {leaks} times")
    return 1 if leaks else 0


if __name__ == "__main__":
    raise SystemExit(main())

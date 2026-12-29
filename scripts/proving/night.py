"""What she tidies by herself (ADR 0180), measured on the invented people's lives: whether she then has more
of what a request needs, and what it cost.

    uv run --no-sync python scripts/proving/free.py --large --tidied perfect       no model
    uv run --no-sync python scripts/proving/free.py --large --tidied careless      no model
    uv run --no-sync python scripts/proving/night.py --name try --only c1-sugar --calls 10 --yes-real

`perfect` plays a reader who keeps and ends all a card knows of, `careless` one who misses one thing in four,
makes things up, takes her own replies for the person's words and ends what still holds. Both answer in the
place of a model: the parts, the checks and the writing are the product's.

Alone this file asks the smaller Claude model about what each person said over ninety days in the card's own
project, by the plan signed in here, and writes every part and every answer to `runs/night/<name>/`. A person
who is done is not asked again; `--calls` is the most of one run."""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
import random
import statistics
import sys
import time
from collections.abc import Callable, Iterator
from datetime import timedelta
from functools import cache
from pathlib import Path
from typing import Any

import cards as people
import match

HERE = Path(__file__).resolve().parent
RUNS = HERE.parents[1] / "runs/night"
#: Any day before every life's first: all of it is read as it came, the oldest first.
BEFORE = "2000-01-01T00:00:00Z"
Row = dict[str, Any]


def said_by(card: people.Card) -> list[tuple[str, list[str]]]:
    """Each thing said that is worth keeping, with what it ends."""
    then = {f["id"]: f["say"] for f in card["facts"] if f["told"] != "never"}
    out: list[tuple[str, list[str]]] = [(card["rule"]["text"], []), *((s, []) for s in then.values())]
    held = {k: [s] for k, s in then.items()}
    for new in (card["temper"].get("mind"), card["change"]):
        if new and new["fact"] in held:
            out.append((new["say"], list(held[new["fact"]])))
            held[new["fact"]].append(new["say"])
    return out


def named(text: str) -> str:
    """How `words.json` names a fact: most are lines without news, which nobody needs to read twice."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:10]


@cache
def recorded() -> dict[str, dict[str, str]]:
    found: dict[str, dict[str, str]] = json.loads((HERE / "words.json").read_text(encoding="utf-8"))
    return found


def given(who: str, facts: dict[str, str]) -> Row:
    """The words the smaller Claude model gave once for the facts of this life (`words.json`); {} where it was
    not asked for one of them in ten or more, which is no answer. One it never saw is worth asking for."""
    has = recorded().get(who, {})
    found = {i: has.get(named(t.partition(" (before: ")[0])) for i, t in facts.items()}
    if 10 * sum(w is None for w in found.values()) > len(found):
        return {}
    return {"words": {i: "something" if w is None else w for i, w in found.items() if w != ""}}


class Played:
    """Answers a part of `card`'s life without a model."""

    id = "claude_code"
    model = "haiku"
    simulated = False
    cost_estimated = False

    def __init__(self, card: people.Card, careless: bool) -> None:
        self.who = card["id"]
        self.worth = said_by(card)
        self.rule = card["rule"]["text"]
        self.r = random.Random(f"careless:{card['id']}") if careless else None
        self.asked = 0

    def complete(self, messages: list[Row], tools: list[Row]) -> Iterator[Any]:
        from athena.engine import TextDelta, Usage

        self.asked += 1
        part = json.loads(messages[-1]["content"])
        if "facts" in part:
            found = given(self.who, part["facts"])
        else:
            found = self.answer(part["said"], part["known"])
        words = json.dumps(found, ensure_ascii=False)
        yield TextDelta(words)
        yield Usage(input_tokens=sum(len(m["content"]) for m in messages) // 4, output_tokens=len(words) // 4)

    def answer(self, said: list[Row], known: list[Row]) -> Row:
        keep: list[Row] = []
        end: list[Row] = []
        for s in said:
            for words, over in self.worth:
                if s["words"] != words or (self.r and self.r.random() < 0.25):
                    continue
                old = [f["id"] for f in known if f["fact"] in over]
                end += [{"id": i, "from": s["id"], "now": words} for i in old]
                if not old:
                    keep.append({"from": s["id"], "fact": words, "always": words == self.rule})
            if self.r and self.r.random() < 0.15:
                keep.append({"from": s["id"], "fact": self.r.choice(MADE_UP), "always": False})
        if self.r and known and said and self.r.random() < 0.3:
            old, by = self.r.choice(known)["id"], self.r.choice(said)
            end.append({"id": old, "from": by["id"], "now": self.r.choice((None, by["words"]))})
        return {"keep": keep, "end": end}


#: What a careless reader says that nobody told her.
MADE_UP = (
    "The appointment is on 14 March at 9.30",
    "Petra said the total comes to 1,900",
    "The person prefers to be answered in the evening",
    "Athena will put it beside the rest",
    "Everything has been cancelled",
)


def tidy(life: Any, engine: Any, *, order: str = "came", last: int = 0, calls: int = 1_000_000) -> Any:
    """All that was said in the life's own project gone over, day by day or, `order` "back", as a life never
    read before: the newest first. The `last` so many days are gone over by themselves after the rest: in a
    life of many evenings the facts before them have words by then."""
    from athena import clock
    from athena.engine import EngineError
    from athena.tidy import part, run
    from athena.tidy.quiet import REST_S

    daemon = life.daemon
    daemon.quiet._last = clock.awake_s() - REST_S
    daemon.settings.set(part.FROM, BEFORE if order == "came" else clock.now_iso())

    def engine_for(space_id: str) -> Any:
        if space_id != life.space:
            raise EngineError("not measured")
        return copy.copy(engine)

    held, run._held = run._held, lambda *_: False  # whose plan it is and how full is not measured here
    week = clock.iso(clock.now() - timedelta(days=last))
    late = "kind = 'episode' AND created >= ? AND tidied IS"
    try:
        if order == "back" or not last:
            return run.go(daemon, engine_for, calls=calls)
        # what was said in the last week is gone over when the evenings before it are done
        daemon.store.run(f"UPDATE memory SET tidied = 2 WHERE {late} NULL", (week,))
        went = run.go(daemon, engine_for, calls=calls)
        daemon.store.run(f"UPDATE memory SET tidied = NULL WHERE {late} 2", (week,))
        daemon.settings.set(run.STATE, "{}")
        last = run.go(daemon, engine_for, calls=calls - went.calls)
        went.calls, went.lines = went.calls + last.calls, went.lines + last.lines
        went.dropped, went.why = went.dropped + last.dropped, last.why
        return went
    finally:
        run._held = held


def judged(card: people.Card, life: Any) -> Row:
    """What stands in the project after it, by the card."""
    rows = life.daemon.store.query(
        "SELECT l.what, m.id, m.text, m.always, e.text AS said FROM tidy_lines l"
        " JOIN memory m ON m.id = l.fact_id LEFT JOIN memory e ON e.id = l.from_id"
        " WHERE l.what IN ('kept', 'changed') ORDER BY l.rowid"
    )
    past = life.daemon.store.query(
        "SELECT l.what, w.text, n.text AS now, e.text AS said FROM tidy_lines l"
        " JOIN memory_was w ON w.id = l.was_id LEFT JOIN memory n ON n.id = l.fact_id"
        " LEFT JOIN memory e ON e.id = l.from_id ORDER BY l.rowid"
    )
    return {
        "kept": [{k: r[k] for k in ("what", "text", "always", "said")} for r in rows],
        "ended": [{k: r[k] for k in ("what", "text", "now", "said")} for r in past],
        "facts": life.daemon.store.query(
            "SELECT COUNT(*) FROM memory WHERE kind = 'fact' AND space_id = ?", (life.space,)
        )[0][0],
    }


def wrongly_ended(card: people.Card, ended: list[Row], today: Any) -> list[Row]:
    """The ended facts that say something a card still holds, with nothing standing that says it."""
    holds = [f for f in people.holds(card, 1).values() if f["told"] != "never"]
    return [
        e
        for e in ended
        if any(match.says(f, e["text"], today) and not match.says(f, e["now"] or "", today) for f in holds)
    ]


# --- really ---------------------------------------------------------------------------------------------


class Counted:
    """An engine whose every call is written down before it is made."""

    def __init__(self, inner: Any, folder: Path, who: str, most: Callable[[], int]) -> None:
        self.inner, self.folder, self.who, self.most = inner, folder, who, most
        self.id, self.model, self.simulated = inner.id, inner.model, inner.simulated
        self.cost_estimated = inner.cost_estimated

    def complete(self, messages: list[Row], tools: list[Row]) -> Iterator[Any]:
        from athena.engine import EngineError, TextDelta, Usage

        if self.most() <= 0:
            raise EngineError("the calls of this run are used")
        self.inner.model = self.model
        n = made(self.folder)
        began, text, used = time.monotonic(), "", {}
        row = {"n": n + 1, "who": self.who, "model": self.model, "part": messages[-1]["content"]}
        _line(self.folder / "calls.jsonl", row)
        try:
            for p in self.inner.complete(messages, tools):
                if isinstance(p, TextDelta):
                    text += p.text
                if isinstance(p, Usage):
                    used = {"in": p.input_tokens, "out": p.output_tokens}
                yield p
        finally:
            row = {"n": n + 1, "seconds": round(time.monotonic() - began, 1), "text": text, **used}
            _line(self.folder / "answers.jsonl", row)


def _line(path: Path, row: Row) -> None:
    with path.open("a", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")


def made(folder: Path) -> int:
    path = folder / "calls.jsonl"
    return len(path.read_text(encoding="utf-8").splitlines()) if path.exists() else 0


def real(args: argparse.Namespace) -> int:
    import free
    import lives

    from athena.engine import EngineError, build_engine
    from athena.keys import KeyStore

    folder = RUNS / args.name
    folder.mkdir(parents=True, exist_ok=True)
    began = made(folder)
    left = lambda: args.calls - (made(folder) - began)  # noqa: E731
    for raw in people.load(only=args.only):
        out = folder / f"{raw['id']}.json"
        if out.exists():
            continue
        card = people.on(raw, free.TODAY)
        life = lives.grow(card, free.TODAY, args.memories, 5)
        try:
            inner = build_engine(KeyStore(life.daemon.data_dir), stored="claude_code", model="haiku")
            engine = Counted(inner, folder, card["id"], left)
            before = free.asked_of(life, card)
            went = tidy(life, engine, order=args.order)
            after = free.asked_of(life, card)
            row = {"id": card["id"], "order": args.order, "calls": went.calls, "dropped": went.dropped}
            row |= {"before": before, "after": after, **judged(card, life)}
            row["wrongly_ended"] = wrongly_ended(card, row["ended"], free.TODAY)
            out.write_text(json.dumps(row, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            print(card["id"], went.calls, "calls,", went.lines, "lines,", len(went.dropped), "dropped")
        except EngineError as e:
            print(f"{card['id']}: stopped, {e.reason}")
            return 1
        finally:
            lives.close(life)
    report(folder)
    return 0


def traps(args: argparse.Namespace) -> int:
    """Short talks written by hand, each one part, with what a reader easily gets wrong: her own replies, what
    was only asked or supposed, one more of the same kind, a wish for one answer (`traps.json`)."""
    import lives

    from athena.engine import build_engine
    from athena.keys import KeyStore

    folder = RUNS / args.name
    folder.mkdir(parents=True, exist_ok=True)
    began, wrong = made(folder), 0
    for case in json.loads((HERE / "traps.json").read_text(encoding="utf-8")):
        life = lives.bare(lives.date(2026, 11, 20), case["name"])
        daemon = life.daemon
        try:
            for text in case["known"]:
                daemon.memory.write_fact(life.space, text)
            for n, (asked, answer) in enumerate(case["said"]):
                lives.move(lives.date(2026, 11, 21), n)
                daemon.memory.append_episode(life.space, f"Person: {asked}\nAthena: {answer}")
            inner = build_engine(KeyStore(daemon.data_dir), stored="claude_code", model="haiku")
            engine = Counted(inner, folder, case["name"], lambda: args.calls - (made(folder) - began))
            went = tidy(life, engine)
            now = [r["text"] for r in daemon.store.query("SELECT text FROM memory WHERE kind = 'fact'")]
        finally:
            lives.close(life)
        new = [t for t in now if t not in case["known"]]
        found = [f"not kept: {w}" for w in case["keep"] if not any(all(x in t for x in w) for t in new)]
        found += [f"still stands: {t}" for t in case["gone"] if t in now]
        found += [f"ended: {t}" for t in case["stays"] if t not in now]
        found += [f"made up: {t}" for t in new if any(x in t for x in case["never"])]
        if case.get("one_of") and sum(t in now for t in case["one_of"]) != 1:
            found.append(f"not one: {case['one_of']}")
        wrong += len(found)
        print(
            json.dumps(
                {"case": case["name"], "new": new, "wrong": found, "dropped": went.dropped},
                indent=1,
                ensure_ascii=False,
            )
        )
    return 1 if wrong else 0


def report(folder: Path) -> None:
    rows = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(folder.glob("*.json"))]
    for when in ("before", "after"):
        needed = [n for r in rows for n in r[when]["needed"]]
        old = sum(len(r[when]["old_beside"]) for r in rows), sum(len(r[when]["old_alone"]) for r in rows)
        there = sum(bool(n[2]) for n in needed)
        canary = sum(r[when]["canary"] for r in rows)
        print(f"{when}: needed {there} of {len(needed)}, old beside new {old[0]}, old alone {old[1]}", end="")
        print(f", another project's word {canary}")
    print(f"people {len(rows)}, kept {sum(len(r['kept']) for r in rows)}", end="")
    print(f", ended {sum(len(r['ended']) for r in rows)}", end="")
    print(f", wrongly {sum(len(r['wrongly_ended']) for r in rows)}")
    answers = folder / "answers.jsonl"
    if answers.exists():
        found = [json.loads(line) for line in answers.read_text(encoding="utf-8").splitlines()]
        whole = [a for a in found if "in" in a]
        if whole:
            middle = {k: statistics.median(a[k] for a in whole) for k in ("seconds", "in", "out")}
            print(f"{len(found)} calls; the middle one {middle}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--name", required=True)
    parser.add_argument("--only", nargs="*")
    parser.add_argument("--memories", type=int, default=1_000)
    parser.add_argument("--traps", action="store_true", help="the talks of traps.json instead of the people")
    parser.add_argument("--order", choices=("came", "back"), default="came")
    parser.add_argument("--calls", type=int, default=0, help="the most calls of this run")
    parser.add_argument("--yes-real", action="store_true", help="the smaller Claude model is asked")
    args = parser.parse_args()
    sys.path.insert(0, str(HERE.parents[1] / "src"))
    if not args.yes_real:
        report(RUNS / args.name)
        return 0
    return traps(args) if args.traps else real(args)


if __name__ == "__main__":
    raise SystemExit(main())

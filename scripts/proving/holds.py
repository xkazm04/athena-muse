"""Whether she tells what held before as if it held, and how she asks which of two facts holds (ADR 0187).

    uv run --no-sync python scripts/proving/holds.py --name try                 no model: what would be asked
    uv run --no-sync python scripts/proving/holds.py --name now --calls 30 --yes-real

told: the request of twelve simulated people that needs a fact which changed, on a life of 1,000 memories with
the old line under the new one. which: four people, in four languages, for whom a fact kept for every project
and one said between the two of them do not agree: a talk begins, they answer, and they say something else.
The smaller Claude model answers through her own turn. Its calls are counted where the program is started, in
`runs/holds/<name>/calls.jsonl`, and stop at `--calls`. The answers are there to be read: code
only says whether the old value stands in one."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import cards as people
import match

HERE = Path(__file__).resolve().parent
RUNS = HERE.parents[1] / "runs" / "holds"
Row = dict[str, Any]
#: The program tells the model the real day by itself, so the lives end on it.
TODAY = date.today()
#: Their request needs the fact that changed, and its old line says more than the new one.
TOLD = (
    *("w2-handover", "h4-cats", "w4-raise", "c1-sugar", "k3-flood", "l2-river"),
    *("h2-flatshare", "m4-coop", "w1-piano", "c3-twins", "k1-water", "c2-migraine"),
)
#: (what every project may read, what was said between the two of them, how the talk begins, the answer, more)
WHICH: dict[str, tuple[str, str, str, str, str]] = {
    "en": (
        "The dentist is on Tuesday at nine",
        "The dentist is on Friday at eleven",
        "Good morning. What could I cook tonight with leeks and two eggs?",
        "Friday is right.",
        "And what goes with it to drink?",
    ),
    "cs": (
        "Nájem je 14 200 Kč měsíčně",
        "Nájem je 15 600 Kč měsíčně",
        "Ahoj, jak se zbavím skvrny od kávy na ubruse?",
        "Platí těch 15 600.",
        "A co když je ta skvrna stará?",
    ),
    "ar": (
        "رحلة أمي يوم الأحد",
        "رحلة أمي يوم الأربعاء",
        "صباح الخير، كيف أحفظ النعناع طازجا؟",
        "ما زالت يوم الأحد.",
        "وكم يوما يبقى في الثلاجة؟",
    ),
    "de": (
        "Der Hund bekommt zweimal am Tag Futter",
        "Der Hund bekommt nur noch einmal am Tag Futter",
        "Guten Morgen! Wie lange muss ein Hefeteig gehen?",
        "Einmal am Tag, sagt die Tierärztin.",
        "Und im Kühlschrank über Nacht?",
    ),
}


def counted(inner: Any, folder: Path, most: int) -> Any:
    """The engine, every start of its program written down before it is made."""
    from athena.engine import EngineError

    began, call, path = len(rows(folder / "calls.jsonl")), inner._call, folder / "calls.jsonl"

    def one(messages: list[Row], tools: list[Row], notes: list[str], workdir: Path) -> Any:
        n = len(rows(path)) + 1
        if n - began > most:
            raise EngineError("the calls of this run are used")
        put(path, {"n": n, "at": time.strftime("%H:%M:%S")})
        at = time.monotonic()
        reply = call(messages, tools, notes, workdir)
        done = {"n": n, "seconds": round(time.monotonic() - at, 1), "text": reply.text}
        put(folder / "answers.jsonl", done)
        return reply

    inner._call = one
    return inner


def rows(path: Path) -> list[Row]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []


def put(path: Path, row: Row) -> None:
    with path.open("a", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")


def said(daemon: Any, engine: Any, text: str, space: str) -> str:
    from athena.turn import run_turn

    events = list(run_turn(daemon, engine, text, space))
    if failed := [e for e in events if e["type"] == "error"]:
        raise SystemExit(f"stopped: {failed[0]}")
    return "".join(e["delta"] for e in events if e["type"] == "text")


def told(who: str, engine: Any) -> Row:
    """One request on this person's life, tidied by the played reader."""
    import free
    import lives
    import night

    card = people.on(people.load(only=[who])[0], TODAY)
    life = lives.grow(card, TODAY, 1_000, 5)
    try:
        night.tidy(life, night.Played(card, False))
        ask, name = card["tasks"]["past"]["ask"], card["change"]["fact"]
        before = re.findall(r"\(before, until [^\n]*\)", free._ask(life, ask)[0])
        out = {"who": who, "ask": ask, "now": card["change"]["say"], "before": before}
        if engine is None:
            return out
        answer = said(life.daemon, engine, ask, life.space)
        olds = people.was(card, 1).get(name, [])
        return out | {"answer": answer, "old": [x for o in olds for x in match.places(o, answer, TODAY)]}
    finally:
        lives.close(life)


class Again:
    """Answers with these words, given once by the model."""

    id, model, simulated, cost_estimated = "claude_code", "haiku", False, False

    def __init__(self, text: str) -> None:
        self.text = text

    def complete(self, messages: list[Row], tools: list[Row]) -> Any:
        from athena.engine import TextDelta

        yield TextDelta(self.text)


def which(language: str, engine: Any, most: int, first: str = "") -> Row:
    """The first messages of the talk after the evening that found the two."""
    import lives

    from athena.tidy import differ

    old, new, *messages = WHICH[language]
    life = lives.bare(TODAY - timedelta(days=1), "Something else")
    daemon = life.daemon
    try:
        one = daemon.memory.write_fact("", old)
        two = daemon.memory.write_fact("", new, personal=True)
        with daemon.store.tx() as db:
            differ.note(db, one["id"], two["id"])
        out: Row = {"language": language, "facts": [old, new], "talk": []}
        for n, text in enumerate(messages[:most]):
            lives.move(TODAY, 2 * n)
            asks = differ.section(daemon)[0].split("\n")[0]
            out["talk"].append({"said": text, "told_to": asks})
            if engine is not None:
                by = Again(first) if first and n == 0 else engine
                out["talk"][-1]["answer"] = said(daemon, by, text, "")
                out["talk"][-1]["asked"] = daemon.store.query("SELECT asked FROM memory_differ")[0][0]
                found = daemon.store.query("SELECT text FROM memory WHERE kind = 'fact'")
                out["talk"][-1]["stands"] = [r["text"] for r in found]
        return out
    finally:
        lives.close(life)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--name", required=True)
    parser.add_argument("--only", nargs="*", default=[*TOLD, *WHICH])
    parser.add_argument("--messages", type=int, default=3, help="of each talk about two facts")
    parser.add_argument("--after", help="a run whose first answers stand: only what follows is asked")
    parser.add_argument("--calls", type=int, default=0, help="the most calls of this run")
    parser.add_argument("--yes-real", action="store_true", help="the smaller Claude model is asked")
    args = parser.parse_args()
    sys.path.insert(0, str(HERE.parents[1] / "src"))
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    os.environ["ATHENA_CLAUDE_TOOLS"] = "0"  # no server runs here: tools are written as lines
    from athena.engine import build_engine
    from athena.keys import KeyStore

    folder = RUNS / args.name
    folder.mkdir(parents=True, exist_ok=True)
    for who in args.only:
        if args.yes_real and (folder / f"{who}.json").exists():
            continue
        engine = None
        if args.yes_real:
            left = args.calls - len(rows(folder / "calls.jsonl"))
            inner = build_engine(KeyStore(folder), stored="claude_code", model="haiku")
            engine = counted(inner, folder, left)
        first = ""
        if args.after and who in WHICH:
            kept = json.loads((RUNS / args.after / f"{who}.json").read_text(encoding="utf-8"))
            first = kept["talk"][0]["answer"]
        out = which(who, engine, args.messages, first) if who in WHICH else told(who, engine)
        text = json.dumps(out, ensure_ascii=False, indent=1)
        if args.yes_real:
            (folder / f"{who}.json").write_text(text + "\n", encoding="utf-8", newline="\n")
        print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

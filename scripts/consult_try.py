"""Puts questions to the real models behind the seats (ADR NEXT-co) and writes who chose what, how long it
took and what it cost. It answers whether a second maker names something the first one missed.

    uv run python scripts/consult_try.py --yes-real --n 20 --data <an empty folder> --out answers.json

Every question is a real call to each maker named with `--makers`, on the person's own plan or key, so it
starts only with `--yes-real`. Without `--questions` it takes the questions of the golden build-ups. A file of
your own is a list of `{"question", "options": [{"id", "label", "means"?}], "decided"?: [...]}`; the question,
its options and what is decided are sent. The data folder is one of its own, never the app's."""

from __future__ import annotations

import argparse
import json
import sys
import time
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from athena.app import Daemon
from athena.consult import packet, run, seats
from athena.contracts import Consult
from athena.keys import KeyStore

GOLDEN = Path(__file__).resolve().parents[1] / "src/athena/buildup/golden.json"


def golden() -> list[dict[str, Any]]:
    """The golden build-ups' questions that offer at least two answers."""
    out: list[dict[str, Any]] = []
    for path in json.loads(GOLDEN.read_text(encoding="utf-8"))["paths"]:
        for q in path["questions"]:
            options = [
                {"id": o["v"], "label": o["label"], "means": o.get("detail", "")}
                for o in q.get("options", [])
                if "locked" not in o and not o.get("required")
            ]
            if len(options) > 1 and q["kind"] in ("choice", "scale"):
                out.append({"question": q["q"], "options": options})
    return out


def spread(questions: list[dict[str, Any]], n: int) -> list[dict[str, Any]]:
    """`n` of them, taken evenly over the whole list, so that they come from many build-ups."""
    if n >= len(questions):
        return questions
    return [questions[i * len(questions) // n] for i in range(n)]


def summary(consults: list[Consult]) -> dict[str, Any]:
    """Per maker: how many it answered, how many answers of its own it offered, its median time and cost."""
    out: dict[str, Any] = {}
    for one in [s for c in consults for s in c["said"]]:
        row = out.setdefault(one["seat"]["maker"], {"said": 0, "failed": 0, "own": 0, "ms": [], "usd": 0.0})
        row["said" if one["state"] == "said" else "failed"] += 1
        row["own"] += "new_option" in one
        row["ms"].append(one.get("ms", 0))
        row["usd"] += one.get("cost_usd", 0.0)
    for row in out.values():
        times = sorted(row.pop("ms"))
        row["median_ms"] = times[len(times) // 2]
    return {"makers": out, "simulated": any(c["simulated"] for c in consults), "questions": len(consults)}


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Put questions to the real models behind the seats.")
    parser.add_argument("--yes-real", action="store_true", help="real calls, on your own plans and keys")
    parser.add_argument("--n", type=int, default=20)
    parser.add_argument("--makers", nargs="+", default=list(seats.MAKERS), choices=seats.MAKERS)
    parser.add_argument("--engine", default="claude_code", help="the engine Athena thinks with")
    parser.add_argument("--questions", type=Path)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    if not args.yes_real:
        print("Every question is a real call on your own plans and keys. Start it again with --yes-real.")
        return 2
    if args.data.exists() and any(args.data.iterdir()):
        print("The data folder must be empty: it is this run's own, never the app's.")
        return 2
    questions = json.loads(args.questions.read_text(encoding="utf-8")) if args.questions else golden()
    questions = spread(questions, args.n)

    def read(_: Daemon, ref: str) -> packet.Asked:
        q = questions[int(ref)]
        choices = tuple(packet.Choice(o["id"], o["label"], o.get("means", "")) for o in q["options"])
        return packet.Asked("", q["question"], choices, tuple(q.get("decided", ())))

    packet.place("lab", read)
    daemon = Daemon.open(args.data)
    done: list[Consult] = []
    try:
        daemon.settings.set_engine(args.engine)
        for maker in args.makers:
            seats.set_maker(daemon, KeyStore(daemon.data_dir), maker, {"on": True})
        for n, q in enumerate(questions):
            asked = run.ask(daemon, "lab", str(n))
            while (came := run.one(daemon, asked["id"]))["state"] == "asking":
                time.sleep(0.2)
            done.append(came)
            picks = {s["seat"]["maker"]: s.get("picks", s["state"]) for s in came["said"]}
            print(f"{n + 1}/{len(questions)} {q['question'][:60]} {picks}", flush=True)
            args.out.write_text(  # after each one: a run that is ended keeps what it paid for
                json.dumps({"summary": summary(done), "consults": done}, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
    finally:
        daemon.store.close()
    print(json.dumps(summary(done), indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())

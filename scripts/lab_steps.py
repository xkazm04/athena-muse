"""Where her answers lead (Think lab, ADR 0176): 24 invented questions on the four invented designs, one
model call each.

    uv run python scripts/lab_steps.py                         the scripted engine: tries this script
    uv run python scripts/lab_steps.py --engine claude_code --model sonnet
    uv run python scripts/lab_steps.py --engine codex --only train

A real engine uses the plan of whoever is signed in. Each question is said to a fresh copy of its design, so
none knows another, and what she would prepare behind an answer is not asked for. Printed: each sentence with
what the map would show, for a person to judge whether it is about that; and what can be counted: answers
that lead, ids that are not there, sentences that name something of the design while their step shows
something else. All of it is kept under `runs/lab-steps/` (never committed).

None of the questions wishes for a change, so an answer that changes the design is a mistake. The last one of
each design only asks something and need not lead."""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import Any

os.environ.setdefault("ATHENA_TWIN_POLL", "0")

from athena.app import Daemon
from athena.errors import ApiError
from athena.lab import reading, session, think

ROOT = Path(__file__).resolve().parents[1]
DESIGNS = ROOT / "apps/desktop/bench/canvas/designs"
RUNS = ROOT / "runs" / "lab-steps"

QUESTIONS = {
    "bakery": (
        "Walk me through what we could lose.",
        "Tell me how the money and the station shop hang together.",
        "Show me what has to happen before we sign.",
        "What does the night work look like in two years?",
        "Why is there a 20,000 that always stays?",
        "Is there anything here you are unsure about?",
    ),
    "clinic": (
        "Show me what happens at a desk when the line is down.",
        "Tell me about the design as if I had never seen it.",
        "Where do the doctors' times come from?",
        "Walk me through a patient who just walks in.",
        "What do we do when a machine breaks?",
        "Do we need a cloud for this?",
    ),
    "school": (
        "Show me how we compare the schools.",
        "Tell me what we may say to the council and what not.",
        "Take me from the sleep to the grades.",
        "Who does the work, and who pays?",
        "What could still stop the trial?",
        "Is one year enough?",
    ),
    "train": (
        "Walk me through one night on the train.",
        "Show me what a sentence in the logbook changes.",
        "Tell me who the passengers are.",
        "Where would we begin building it?",
        "What does the dining car do for the game?",
        "Can the player do anything wrong?",
    ),
}


def fill(daemon: Daemon, made: dict[str, Any]) -> str:
    """A project with this design in it, made through the lab's own door."""
    changes: list[dict[str, Any]] = [
        {"do": "area_add", "id": a["id"], "name": a["name"], "about": a["about"]} for a in made["areas"]
    ]
    for p in made["points"]:
        changes.append({"do": "point_add", **{k: p[k] for k in ("id", "area", "name", "text")}})
    changes += [{"do": "link", **{k: x[k] for k in ("point", "on", "why")}} for x in made["links"]]
    space = session.start(daemon, made["sentence"][:600])["space_id"]
    yes = {"id": "yes", "label": "Yes", "says": "", "changes": changes}
    ask = {
        "kind": "choice",
        "ask": "Like this?",
        "why": "",
        "options": [yes, {**yes, "id": "no", "changes": []}],
    }
    (one,) = session.ready(daemon, space, [ask], session.view(daemon, space)["rev"])
    session.answer(daemon, space, one, "yes")
    return space


def sentences(text: str) -> list[str]:
    """Her reply cut where the steps count it."""
    out: list[str] = []
    rest = text
    while rest:
        n = next((i for i in range(1, len(rest) + 1) if reading.sentences(rest[:i] + " A") > 1), len(rest))
        out.append(rest[:n].strip())
        rest = rest[n:].strip()
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--engine", default="scripted")
    parser.add_argument("--model", default="")
    parser.add_argument("--only", choices=sorted(QUESTIONS), help="one design")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]

    out = RUNS / time.strftime("%Y%m%d-%H%M%S")
    out.mkdir(parents=True)
    think.RUNNER = lambda work: None  # what she would prepare is not asked for
    wrote: list[list[Any]] = []
    steps_of = reading._steps

    def noted(value: Any, reply: str) -> Any:
        wrote.append(value if isinstance(value, list) else [])
        return steps_of(value, reply)

    reading._steps = noted
    daemon = Daemon.open(out / "data", peers=False)
    rows: list[dict[str, Any]] = []
    try:
        daemon.settings.set_engine(args.engine, args.model)
        for name in [args.only] if args.only else QUESTIONS:
            made = json.loads((DESIGNS / f"{name}.json").read_text(encoding="utf-8"))
            names = {r["id"]: r["name"] for r in (*made["areas"], *made["points"])}
            for question in QUESTIONS[name]:
                print(f"\n[{name}] {question}")
                space = fill(daemon, made)
                wrote.clear()
                began = time.monotonic()
                try:
                    told = think.say(daemon, space, question, [], None)["round"]
                except ApiError as e:
                    print(f"  no answer: {e}")
                    rows.append({"design": name, "question": question, "failed": str(e)})
                    continue
                seconds = round(time.monotonic() - began, 1)
                steps: list[Any] = list(told.get("steps", []))
                said = sentences(told.get("reply", ""))
                apart = 0
                for n, sentence in enumerate(said):
                    step = steps[n] if n < len(steps) else None
                    ids = step["ids"] if step else []
                    shown = ", ".join(names.get(k, k) for k in ids) or (
                        "the whole map" if step and step["near"] == "whole" else "-"
                    )
                    print(f"  {sentence}\n      -> {step['near'] if step else 'no step'}: {shown}")
                    named = {k for k, v in names.items() if v.casefold() in sentence.casefold()}
                    apart += bool(ids and named and named.isdisjoint(ids))
                asked = {
                    k for s in (wrote[-1] if wrote else []) if isinstance(s, dict) for k in s.get("ids") or []
                }
                rows.append(
                    {
                        "design": name, "question": question, "seconds": seconds, "reply": told.get("reply"),
                        "said": said, "steps": steps, "wrote": wrote[-1] if wrote else [],
                        "changed": len(told["changed"]),
                        "lost": sorted(str(k) for k in asked if k not in names), "apart": apart,
                    }
                )  # fmt: skip
    finally:
        daemon.store.close()
        (out / "answers.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
    good = [r for r in rows if "failed" not in r]
    print(f"\n{len(good)} of {len(rows)} answered; {sum(bool(r['steps']) for r in good)} lead")
    print(f"ids that are not there: {sum(len(r['lost']) for r in good)}")
    print(f"sentences that name one thing and show another: {sum(r['apart'] for r in good)}")
    print(f"answers that changed the design: {sum(bool(r['changed']) for r in good)}")
    print(f"longest reply: {max((len(r['reply'] or '') for r in good), default=0)} characters")
    print(f"kept in {out.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

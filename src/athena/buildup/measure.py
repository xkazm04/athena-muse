"""FRAMEWORK §10's measures over the 50 golden paths, on the scripted engine (ADR 0091).

Each path is walked through the daemon's own build-up, in memory: the sentence is read, the person
answers the outcome question with Athena's suggestion, lets her decide the rest, and signs. The walk is
scripted, not a person: it measures what the framework fixes (questions against the budget, what Athena
decides herself, locks, gates, grants), not what only people can show (answers changed after the
workspace was built, time to the first overview, signatures declined, whether she understood).

    uv run python -m athena.buildup.measure            # the table, as docs/features/buildup.md quotes it
    uv run python -m athena.buildup.measure --decided  # what the decisions cost her instructions
"""

from __future__ import annotations

import statistics
import sys
from typing import Any, NamedTuple

from athena.app import Daemon
from athena.buildup import blueprint as bp
from athena.buildup import decided as carried
from athena.buildup import golden, session
from athena.engine.scripted import ScriptedEngine
from athena.keys import KeyStore


class Walk(NamedTuple):
    n: int
    path: str
    ceiling: int
    asked: int  # questions that applied and were put to the person or decided at their word
    by_you: int
    decided: int  # Decide for me / Decide the rest
    herself: int  # Athena answered without asking (beyond the budget, read from a connected account)
    locks: int  # options locked, each with its rule
    gates: int  # outputs that still wait for a signature in the workspace
    grants: int  # read-only sources signed for
    sketch: int  # parts in the first sketch, from the sentence alone
    built: int  # parts in the signed workspace
    understanding: int
    told: int  # characters the decisions add to her instructions (decided.py)


def walk(daemon: Daemon, path: dict[str, Any]) -> Walk:
    """One golden path from the sentence to the signature."""
    keys = KeyStore(None)
    made = session.start(daemon, keys, path["request"])
    events = list(session._read(daemon, ScriptedEngine(), made["id"], made["id"], None))
    if events[-1]["type"] != "done":
        raise RuntimeError(f"path {path['n']}: {events[-1]}")
    first = session.view(daemon, session.store(daemon).get(made["id"]))
    plan = first["plan"]
    sketch = len(first["blueprint"]["parts"])
    current = first.get("current")
    if current is not None:
        session.answer(daemon, made["id"], current, None, source="you")
    kept = session.decide_rest(daemon, made["id"])
    signed = session.sign(daemon, keys, made["id"], kept["rev"])
    view = signed["buildup"]
    answers = view["answers"]
    how = [a["source"] for a in answers]
    decided = session.store(daemon).get(made["id"]).get("decided", {})
    return Walk(
        n=path["n"],
        path=path["id"],
        ceiling=plan["budget"]["ceiling"],
        asked=len([a for a in answers if a["question"] not in decided]),
        by_you=how.count("you"),
        decided=sum(1 for a in answers if a["source"] == "athena" and a["question"] not in decided),
        herself=len(decided),
        locks=sum(1 for q in plan["questions"] for o in q["options"] if "locked" in o),
        gates=len(view["signature"]["gates"]) if "signature" in view else 0,
        grants=len(signed["workspace"]["grants"]),
        sketch=sketch,
        built=len(signed["workspace"]["blueprint"]["parts"]),
        understanding=bp.understanding(plan, answers),
        told=len(carried.for_turn(daemon, signed["space"]["id"]) or ""),
    )


def walks() -> list[Walk]:
    out = []
    for path in golden.paths():
        daemon = Daemon.open(None)
        try:
            out.append(walk(daemon, path))
        finally:
            daemon.store.close()
    return out


def table(rows: list[Walk]) -> str:
    head = (
        "| # | Path | Asked / budget | You | Decide for me | Athena alone | Locks | Gates | Grants | Parts |"
    )
    lines = [head, "|" + "---|" * 10]
    for w in rows:
        lines.append(
            f"| {w.n} | {w.path} | {w.asked} / {w.ceiling} | {w.by_you} | {w.decided} | {w.herself} | "
            f"{w.locks} | {w.gates} | {w.grants} | {w.sketch} → {w.built} |"
        )
    asked, budget = sum(w.asked for w in rows), sum(w.ceiling for w in rows)
    lines.append(
        f"\n{len(rows)} paths: {asked} questions asked against a budget of {budget} "
        f"({round(100 * asked / max(1, budget))}%); none over its budget: "
        f"{all(w.asked <= w.ceiling for w in rows)}; {sum(w.locks for w in rows)} locked options, "
        f"{sum(w.gates for w in rows)} outputs waiting for a signature."
    )
    return "\n".join(lines)


def cost(rows: list[Walk]) -> str:
    sizes = [w.told for w in rows]
    return (
        f"{len(sizes)} paths: the decisions add a median of {round(statistics.median(sizes))} characters to "
        f"her instructions, at most {max(sizes)}."
    )


if __name__ == "__main__":
    print(cost(walks()) if "--decided" in sys.argv[1:] else table(walks()))

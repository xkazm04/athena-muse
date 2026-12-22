"""The 50 golden paths as the runner's cases (FRAMEWORK §10), read from the daemon's own copy of the
catalogue (src/athena/buildup/golden.json, which scripts/golden_buildup.mjs keeps equal to paths.js).

Pure data and rules, no browser: tests/test_golden_runner.py imports it, so the case list cannot drift
from the 50 paths, and the scripted persona's policy is checked without a window.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
GOLDEN = REPO / "src" / "athena" / "buildup" / "golden.json"

#: The ways a person answers a question card (FRAMEWORK §1.3), as the runner drives them.
WAYS = ("pick", "own", "assume", "decide", "rest")


@dataclass(frozen=True)
class Case:
    n: int
    id: str
    title: str
    request: str
    persona: str
    domain: str
    budget: int
    intake: str
    archetype: str
    develop: str
    questions: tuple[dict[str, Any], ...]
    tiles: tuple[str, ...]  # every tile the path can draw, in the catalogue's order
    done: tuple[str, ...]


def load(path: Path = GOLDEN) -> list[Case]:
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    out = []
    for p in data["paths"]:
        out.append(
            Case(
                n=p["n"],
                id=p["id"],
                title=p["title"],
                request=p["request"],
                persona=p["persona"],
                domain=p["domain"],
                budget=p["budget"],
                intake=p["intake"],
                archetype=p["archetype"],
                develop=p["develop"]["path"],
                questions=tuple(p["questions"]),
                tiles=tuple(t["id"] for t in p["blueprint"]["tiles"]),
                done=tuple(p["done"]),
            )
        )
    return out


def parse(spec: str, cases: list[Case]) -> list[Case]:
    """`1-50`, `1,3,7`, `release-date`, or a mix; in the catalogue's order, each once."""
    want: set[int] = set()
    by_id = {c.id: c.n for c in cases}
    for part in (s.strip() for s in spec.split(",") if s.strip()):
        if m := re.fullmatch(r"(\d+)-(\d+)", part):
            want.update(range(int(m.group(1)), int(m.group(2)) + 1))
        elif part.isdigit():
            want.add(int(part))
        elif part in by_id:
            want.add(by_id[part])
        else:
            raise ValueError(f"no golden path {part!r}")
    unknown = sorted(want - {c.n for c in cases})
    if unknown:
        raise ValueError(f"no golden path numbered {unknown[0]}")
    return [c for c in cases if c.n in want]


def way(n: int, i: int) -> str:
    """The scripted persona's way of answering the i-th question card (1-based) of path n.

    It takes Athena's suggestion first, then says the second in its own words, is not sure of the third,
    lets her decide the fourth, and takes her suggestion after that; on every fifth path it lets her
    decide the rest from the fifth card on. So the 50 walks press every way out the card offers, and
    the measures of a scripted run say what this policy did, not what a person would.
    """
    if i == 2:
        return "own"
    if i == 3:
        return "assume"
    if i == 4:
        return "decide"
    if i >= 5 and n % 5 == 0:
        return "rest"
    return "pick"


def changes_before_sign(n: int) -> bool:
    """Every third path reopens its second answer before signing and takes Athena's suggestion there."""
    return n % 3 == 0


def own_words(q: dict[str, Any]) -> str | None:
    """What the scripted persona types for a question in its own words: the label of the first option
    it may choose that Athena did not suggest (so the answer moves the blueprint), else her suggestion's."""
    rec = q["rec"] if isinstance(q["rec"], list) else [q["rec"]]
    free = [o for o in q["options"] if "locked" not in o and not o.get("required")]
    other = next((o for o in free if o["v"] not in rec), None)
    pick = other or next((o for o in free if o["v"] in rec), None)
    return pick["label"] if pick else None

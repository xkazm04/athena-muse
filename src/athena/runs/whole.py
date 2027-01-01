"""Several waiting pieces as one change (ADR 0236). A piece the second reader holds something against keeps
all that builds on it waiting, also the piece that mended it. So the newest piece that holds by itself is read
once more together with everything it builds on that is not in yet, as one change from the branch to its head,
and when nothing is left against that, it goes in as one merge: what was wrong in between never stands in the
branch alone.

Here is what is kept of such a reading (`place["whole"]` of the newest piece) and the reading itself; who is
chosen and how it goes in is `PutsInHost`'s."""

from __future__ import annotations

import json
from collections.abc import Sequence
from datetime import timedelta
from pathlib import Path
from typing import Any

from athena import clock
from athena.runs import reading
from athena.runs.git import Git
from athena.runs.store import Run

#: Lines beside each change: fewer than for a single piece, since the whole has to fit.
AROUND = 3
#: After each reading without an answer, minutes until the next; after the last of them it is the person's.
PAUSES_MIN = (5, 15, 60, 180)


def stands(last: Run, under: Sequence[Run]) -> list[list[str]]:
    """What a reading is of: each piece with the commit it stands at, the oldest first."""
    return [[run.id, run.place.get("head", "")] for run in (*under, last)]


def kept(last: Run) -> dict[str, Any]:
    found: dict[str, Any] = json.loads(last.place.get("whole", "{}"))
    return found


def passed(last: Run, under: Sequence[Run]) -> bool:
    """Whether these were read as one with nothing left against them. Some may have gone in since."""
    had = kept(last)
    return had.get("verdict") == "accept" and all(one in had["of"] for one in stands(last, under))


def refused(last: Run, under: Sequence[Run]) -> bool:
    had = kept(last)
    return had.get("verdict") == "again" and had["of"] == stands(last, under)


def too_large(last: Run, under: Sequence[Run]) -> bool:
    had = kept(last)
    return had.get("verdict") == "large" and had["of"] == stands(last, under)


def note_large(last: Run, under: Sequence[Run]) -> None:
    """Writes into `last` that the pieces are too much to be read as one; whoever calls saves it."""
    last.place["whole"] = json.dumps({"of": stands(last, under), "verdict": "large"})


def rests(last: Run, under: Sequence[Run]) -> bool:
    """Whether a reading without an answer is not to be tried again now."""
    had = kept(last)
    if had.get("verdict") != "unsure" or had["of"] != stands(last, under):
        return False
    until = clock.parse_iso(had.get("next", ""))
    return until is None or clock.now() < until


def patch(git: Git, top: Path, branch: str, last: Run) -> str:
    """What the branch would get, as one change; "" when the two have nothing in common."""
    head = last.place["head"]
    shared = git.common(top, f"refs/heads/{branch}", head)
    return "" if shared is None else git.patch(top, shared, head, AROUND)


def fits(change: str) -> bool:
    return 0 < len(reading.parts_of(change)) <= reading.WHOLE_PARTS_MAX


def held_so_far(pieces: Sequence[Run]) -> list[str]:
    """What was held against any of the pieces, and the last time they were read as one. The oldest first."""
    out = [one for run in pieces for one in run.body.get("objections") or []]
    as_one = [had["remarks"] for run in pieces if (had := kept(run)).get("verdict") == "again"]
    return [*out, *as_one[-1:]]


def read(
    ask: reading.Ask,
    last: Run,
    under: Sequence[Run],
    held: Sequence[str],
    change: str,
    *,
    serious: bool = False,
) -> reading.Whole:
    goals = [
        f"{run.body['title']}\nDone when: {run.place.get('done_when', '')}".strip() for run in (*under, last)
    ]
    return reading.of_several(ask, goals, held, change, serious=serious)


def keep(last: Run, under: Sequence[Run], found: reading.Whole) -> None:
    """Writes into `last` what a reading came to; whoever calls saves it."""
    had, of = kept(last), stands(last, under)
    now: dict[str, Any] = {"of": of, "verdict": found.verdict}
    last.body.pop("held_together", None)
    if found.verdict == "again":
        now["remarks"] = last.body["held_together"] = found.remarks
    elif found.verdict == "unsure":
        n = int(had.get("n", 0)) + 1 if had.get("of") == of else 1
        now["n"] = n
        if n <= len(PAUSES_MIN):
            now["next"] = clock.iso(clock.now() + timedelta(minutes=PAUSES_MIN[n - 1]))
    last.place["whole"] = json.dumps(now)

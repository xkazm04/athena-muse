"""Rubrics (ADR 0010): the places a shaping conversation covers, in order, and when it is done.

Coverage comes from the sketch alone, never from what a model claims. The chore's seven slots are one
rubric (`CHORE_RUBRIC`); a twin's places are another, on the same code. The module-level `SLOTS`,
`REQUIRED`, `coverage`, `agreed` and `open_slots` are the chore's, kept for the drafts code that reads
them.
"""

from __future__ import annotations

import typing
from typing import cast

from athena.contracts import Coverage, Sketch, SketchKind, Slot
from athena.sketching.rubric import Rubric

# --- the chore's rubric (ADR 0007) -----------------------------------------------------------------

SLOTS: tuple[Slot, ...] = ("need", "apps", "inputs", "steps", "hand", "output", "never")
REQUIRED: tuple[Slot, ...] = ("need", "apps", "hand", "output")
_CHORE_KINDS: tuple[str, ...] = typing.get_args(SketchKind)
_USUAL: dict[Slot, str] = {
    "need": "step",
    "apps": "app",
    "inputs": "source",
    "steps": "step",
    "hand": "gate",
    "output": "output",
    "never": "never",
}

CHORE_RUBRIC = Rubric(
    places=SLOTS,
    # REQUIRED slots at 1; the rest need her proposal at least, or the person's "leave it open".
    required={s: 1 if s in REQUIRED else 0.5 for s in SLOTS},
    meaning={
        "need": "the job, in the person's own words",
        "apps": "where it happens (the websites or apps)",
        "inputs": "what she reads (pages, mail, calls, letters)",
        "steps": "the order she works in",
        "hand": "what waits for the person's signature",
        "output": "what the person gets at the end",
        "never": "what she must never do or touch",
    },
    kinds=_CHORE_KINDS,
    # Any kind may sit in any slot; the usual one leads.
    allowed={s: (k, *(x for x in _CHORE_KINDS if x != k)) for s, k in _USUAL.items()},
)


def coverage(sketch: Sketch, skipped: frozenset[Slot] = frozenset()) -> Coverage:
    """The chore's coverage per slot (see `Rubric.tally`)."""
    return cast("Coverage", CHORE_RUBRIC.coverage(sketch, frozenset(skipped)))


def agreed(cov: Coverage) -> bool:
    """REQUIRED slots at 1; the rest at 0.5, 1 or "skipped"."""
    return CHORE_RUBRIC.agreed(cov)


def open_slots(cov: Coverage) -> list[Slot]:
    """Slots with no confirmed node and not skipped (at 0 or 0.5), in rubric order."""
    return cast("list[Slot]", CHORE_RUBRIC.open_places(cov))

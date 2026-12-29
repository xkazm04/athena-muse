"""What of her memory stands in one turn's instructions (ADR 0137), in this order:

- what always holds here, whole, beside the room (`Memory.standing`: its own is limited where one is written);
- the facts kept in this very space: all of them when they fit, else the newest that fit, the oldest of them
  first, so the block reads the same from turn to turn and an engine's prompt cache holds. From the second
  third of the room on, one she found nobody would ask for gives way to the next (ADR 0187);
- under a fact that changed, what it was before, marked as what does not hold;
- what the words of this message find besides: facts first, then exchanges, with at least a third of the room;
- with room left after those, the facts kept here before the ones above.

A fact is whole or not there; the first line of the block says how many are not. An exchange may be cut, and
says so.
"""

from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass, field

from athena.contracts import MemoryRow, RecalledItem, RecallHow
from athena.memory import BEFORE_SAID, CUT_ASK, Memory

#: Said once above the memories: each line carries its day.
NEWER_HOLDS = "Each memory below says the day it was kept; where two disagree, the newer one holds."
#: How many facts, and how many exchanges, the words of a message may find.
FOUND = 24
#: An exchange is not cut to much less than this: with less room for each, fewer of them stand there.
EXCHANGE_MIN = 400
#: At most so many exchanges: what is left of the room holds more as facts.
EXCHANGES = 8
#: How much of the room says what a changed fact was before.
BEFORE_ROOM = 900


@dataclass
class Held:
    """The sections of her instructions that memory fills, and the memories they hold (ADR 0048)."""

    sections: list[str] = field(default_factory=list)
    items: list[RecalledItem] = field(default_factory=list)


def _item(row: MemoryRow, how: RecallHow) -> RecalledItem:
    item: RecalledItem = {
        "id": row["id"],
        "line": row["line"],
        "kind": row["kind"],
        "space_id": row["space_id"],
        "how": how,
    }
    if "by" in row:
        item["by"] = row["by"]
    return item


def held(
    memory: Memory,
    space_id: str,
    text: str,
    room: int,
    *,
    said: Collection[str] = (),
    hidden: Collection[str] = (),
    core: bool = True,
) -> Held:
    """The memory of a turn in `space_id` that asks `text`, in at most `room` characters beside what always
    holds. `said`: the exchanges its history tells already; `hidden`: what the person left out of it;
    `core=False`: a connected app asks, and nothing of core's is in it."""
    always = memory.standing(space_id, skip=hidden, core=core)
    out = set(hidden) | {r["id"] for r in always}
    third = room // 3
    kept, used, total = memory.newest(space_id, third, skip=out)
    out |= {r["id"] for r in kept}
    more, took, _ = memory.newest(space_id, 2 * third - used, skip=out, asked_for=True)
    kept = sorted([*more, *kept], key=lambda r: r["created"])
    out |= {r["id"] for r in more}
    left = room - used - took

    found = memory.recall(space_id, text, FOUND, exclude=said, skip=out, core=core)
    shown = set(memory.words(kept))
    facts = []
    for row, fact in zip(rows := [r for r in found if r["kind"] == "fact"], memory.words(rows), strict=True):
        if len(fact) <= left and fact not in shown:
            facts.append(row)
            left -= len(fact)
    before = memory.before([*kept, *facts], min(BEFORE_ROOM, left))
    left -= sum(map(len, before.values()))
    exchanges, least, whole = [], 0, 0
    spoken_of = [r for r in found if r["kind"] == "episode"]
    old = memory.overtaken(spoken_of)
    for row, words in zip(
        rows := [r for r in spoken_of if r["id"] not in old][:EXCHANGES], memory.sizes(rows), strict=True
    ):
        if (least := least + min(words, EXCHANGE_MIN)) > left:
            break
        exchanges.append(row)
        whole += words
    spoken = memory.entries(exchanges, left, CUT_ASK)
    left = max(0, left - whole)

    out |= {r["id"] for r in facts}
    older, took, _ = memory.newest(space_id, left, skip=out, asked_for=True)
    rest = memory.newest(space_id, left - took, skip={*out, *(r["id"] for r in older)})[0]
    older = sorted([*rest, *older], key=lambda r: r["created"])

    here = " for this project" if space_id else ""
    but = ", without those nobody would ask for" if memory.passes_over(space_id) else ""
    result = Held()
    if always or kept or facts or exchanges or older:
        result.sections.append(f"{NEWER_HOLDS} {BEFORE_SAID}" if before else NEWER_HOLDS)
    if always:
        result.sections.append(memory.standing_words(always))
    if total:
        some = (
            f" (the newest {len(kept)} of {total} facts{but}; `recall` finds the others)"
            if len(kept) < total
            else ""
        )
        result.sections += [f"### Kept{here}{some}", *memory.whole(kept, before)]
    if facts or exchanges:
        result.sections += ["### From memory", *memory.whole(facts, before), *spoken]
    if older:
        result.sections += [f"### Kept{here} before those", *memory.whole(older)]
    result.items = [
        *(_item(r, "always") for r in always),
        *(_item(r, "kept") for r in kept),
        *(_item(r, "found") for r in (*facts, *exchanges)),
        *(_item(r, "kept") for r in older),
    ]
    return result

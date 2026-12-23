"""What one part of a need's page is asked to answer (ADR NEXT-e, needs.md): the lines each kind answers, as
`needs/parts.py` takes them, and what each variant asks of them. `needs/threads.py` puts them in each
part's call (BUILD_FRAME's `{lines}`). Moved out of threads.py unchanged, so a checklist line's cost and
its layer (COMPOSITION.md 4) can be asked for here; the detail package owns this file."""

from __future__ import annotations

from athena.contracts import COLUMNS_MAX, ITEM_GROUP_MAX, OutlineSlot

#: The lines each kind answers, as `needs/parts.py` takes them.
LINES_OF: dict[str, str] = {
    "table": '{"columns": ["...", "..."], "rows": [["...", 12], ["...", 30]]}: at most '
    f"{COLUMNS_MAX} columns, the first naming each row; a figure is a number, never text.",
    "checklist": '{"items": [{"text": "..."}, {"text": "..."}]}: each a thing to do, bring, book or check.',
    "timeline": '{"steps": [{"when": "...", "text": "..."}]}: `when` a date like 2027-04-01, a time like '
    "08:30, or a few words, in order.",
}
#: What each variant asks of the lines.
DRAWN_AS: dict[str, str] = {
    "ledger": "Drawn as a ledger: money, one row a line of it, its amounts as numbers in one column.",
    "cards": "Drawn as cards: one row an option, its columns what tells the options apart.",
    "steps": "Drawn as steps: the lines in the order they are done.",
    "groups": f'Drawn in groups: each line has a "group", a head of at most {ITEM_GROUP_MAX} characters.',
    "route": "Drawn as a route: one step a leg of the journey, `when` its day or date.",
    "schedule": "Drawn as a schedule: one step a slot of the day, `when` its time like 08:30.",
    "milestones": "Drawn as milestones: one step a dated deadline, `when` its date.",
}


def lines_for(slot: OutlineSlot) -> str:
    """The `{lines}` of one part's call: what its kind answers, and what its variant asks of them."""
    lines = LINES_OF[slot["kind"]]
    if (drawn := DRAWN_AS.get(slot.get("variant") or "")) is not None:
        lines += "\n" + drawn
    return lines

"""What one part of a need's page is asked to answer (ADR NEXT-e, needs.md): the lines each kind answers, as
`needs/parts.py` takes them, and what each variant asks of them. `needs/threads.py` puts them in each
part's call (BUILD_FRAME's `{lines}`). Moved out of threads.py, so a checklist line's cost and its layer
(COMPOSITION.md 4) are asked for here: `needs/detail.line_fields` reads them back."""

from __future__ import annotations

from athena.contracts import COLUMNS_MAX, ITEM_GROUP_MAX, OutlineSlot

#: The lines each kind answers, as `needs/parts.py` takes them.
LINES_OF: dict[str, str] = {
    "table": '{"columns": ["...", "..."], "rows": [["...", 12], ["...", 30]]}: at most '
    f"{COLUMNS_MAX} columns, the first naming each row; a figure is a number, never text. A head is a "
    'few words, and a column of figures names its unit in its head, as "Cost (EUR)" or "Change (%)": '
    "the page sets its numbers in it. Money is the whole amount (9200000, never 9.2 with millions in "
    "the head), so it reads as every other sum on the page. A column holds what is known: never the "
    'same words in every row ("Not booked yet", "Add your times"); leave such a column out until it '
    "has them. A cell you do not know is null, never 0. An amount in words is never a cell's figure: "
    'its number goes in a money column ("Price (CZK)"), and the page writes it. The column that answers '
    "the need (the reorder point, the price to ask) comes right after the first, the working after it. "
    "One table holds one kind of row: leave rows of another kind out (examples with their prices are "
    "another part, not rows under the factors); a column only some rows fill is the sign of two kinds. "
    "Rows that build a figure (a base and what is added to it) add up to it, and the page sums them: "
    "give no row of their total, subtotal or budget, which would be counted as one more line; amounts "
    'that each move a figure without making it up say so in their head, as "Effect on price (CZK, not a '
    'sum)".',
    "checklist": '{"items": [{"text": "...", "cost": 450, "currency": "EUR", "detail": "choose"}, '
    '{"text": "..."}]}: '
    "each a thing to do, bring, book or check. On a line that costs money give `cost`, a number, and "
    "`currency`, its code like EUR: what the person named, else your estimate for their place. On a line "
    'that needs more than a tick give `detail`: "choose" where they pick between ways of doing it (a '
    'venue, a cake, the music), "plan" on the line that is the plan of the day itself, "letter" on a line '
    "that is a letter or an email to write (to the guests). Most lines have neither. No line is the "
    "list's total or its budget: the page sums the costs. When the person "
    'named how many there are ("a list of 14 documents"), give that many lines, one each.',
    "timeline": '{"steps": [{"when": "...", "text": "..."}]}: `when` a date like 2027-04-01, a time like '
    "08:30, or a few words, in order.",
}
#: What each variant asks of the lines.
DRAWN_AS: dict[str, str] = {
    "ledger": "Drawn as a ledger: money, one row a line of it, its amounts as numbers in one column "
    "whose head names its currency.",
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

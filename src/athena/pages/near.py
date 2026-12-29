"""What is due on a project today and tomorrow, and what they gave a day that is behind it and is still open:
the corner over every page of hers. Which days those are is decided in one place for the page and for Home
(`own/calls.py`, read as `called.things`); here stands only how the corner names them."""

from __future__ import annotations

from collections.abc import Collection

from athena import called, clock
from athena.contracts import OwnKind, OwnSet, PageNear, PageNearRow, PageRecord
from athena.own import past

#: More than these are counted, not named.
ROWS_MAX = 3
#: Of so many of the others the window may ask whether the page shows them itself.
REST_MAX = 100


def near(
    own: OwnSet, records: list[PageRecord], day: str, began: str = "", me: Collection[str] = called.THEM
) -> PageNear | None:
    """None when nothing is. `began`: the moment of its first page. `me`: what the person is called. Tomorrow
    stands here all day, for the page is open already; Home tells it in the evening."""
    since = past.day_of(began) if clock.parse_iso(began) else began
    found = called.things(own, records, day, me, since)
    behind = tuple(t for t in found if t.how in ("asks", "late"))
    all_ = [*called.told(found, "today", "near"), *called.told_ahead(found), *behind]
    if not all_:
        return None
    kinds = {k["key"]: k for k in own["kinds"]}
    by = {f"{r['kind']}:{r['key']}": r for r in records}
    rows = []
    for t in all_[:ROWS_MAX]:
        row: PageNearRow = {"of": t.ref, "title": t.title, "day": t.day, "how": t.how}
        if t.hers:
            row["drafted"] = True
        if who := _who(kinds, by, by[t.ref]):
            row["who"] = who
        rows.append(row)
    told: PageNear = {"day": day, "rows": rows, "more": len(all_) - len(rows)}
    if rest := [t.ref for t in all_[ROWS_MAX : ROWS_MAX + REST_MAX]]:
        told["rest"] = rest
    return told


def _who(kinds: dict[str, OwnKind], by: dict[str, PageRecord], r: PageRecord) -> str:
    """The name of what its first filled link leads to, where the person gave it. Two of the same kind (whose
    turn, and who steps in): only the page knows which of them it is today, so none is said."""
    to = [
        (f["key"], found)
        for f in kinds[r["kind"]]["fields"]
        if f["type"] == "link" and (found := by.get(f"{f.get('kind')}:{r['fields'].get(f['key'])}"))
    ]
    if not to or to[0][0] in r.get("guessed", []) or any(x["kind"] == to[0][1]["kind"] for _, x in to[1:]):
        return ""
    return str(to[0][1]["fields"].get(kinds[to[0][1]["kind"]]["title"]) or "")

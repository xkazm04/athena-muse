"""What is due on a project today and tomorrow, and what they gave a day that is behind it and is still open.
Worked out from the records for every page, so that no page has to think of it: on a walk a bill of
3,480 euros due on the next day stood as one row among five."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import date, timedelta
from typing import cast

from athena.contracts import OwnKind, OwnList, OwnSet, PageNear, PageNearRow, PageRecord
from athena.own import figures, rules

#: More than these are counted, not named.
ROWS_MAX = 3


def near(own: OwnSet, records: list[PageRecord], day: str, began: str = "") -> PageNear | None:
    """None when nothing is. What was missed counts from `began`, the day of its first page: what lay before
    is not late. A day she only drafted is nobody's word, so it is never called due."""
    tomorrow = (date.fromisoformat(day) + timedelta(days=1)).isoformat()
    kinds = {k["key"]: k for k in own["kinds"] if not k.get("retired")}
    by = {f"{r['kind']}:{r['key']}": r for r in records if r["kind"] in kinds}
    rows: dict[str, PageNearRow] = {}
    for ref, field, on, owed in _open(own, by, day):
        r = by[ref]
        if not on or on > tomorrow or field in r.get("guessed", []) or (on < day and not owed):
            continue
        if on < day and began and on < began[:10]:
            continue
        title = str(r["fields"].get(kinds[r["kind"]]["title"]) or "")
        if title and (ref not in rows or on < rows[ref]["day"]):
            rows[ref] = {"of": ref, "title": title, "day": on}
            if who := _who(kinds, by, r):
                rows[ref]["who"] = who
    if not rows:
        return None
    # today, tomorrow, and then what was missed, the latest first: that is the one still worth doing
    ahead = sorted((x for x in rows.values() if x["day"] >= day), key=lambda x: x["day"])
    late = sorted((x for x in rows.values() if x["day"] < day), key=lambda x: x["day"], reverse=True)
    all_ = [*ahead, *late]
    return {"day": day, "rows": all_[:ROWS_MAX], "more": len(all_) - len(all_[:ROWS_MAX])}


def _open(own: OwnSet, by: dict[str, PageRecord], day: str) -> Iterator[tuple[str, str, str, bool]]:
    """Every record that is not settled, the field its day comes from, that day, and whether it is owed: only
    then can it be late."""

    def on(ref: str, field: str) -> str:
        return str(by[ref]["fields"].get(field) or "")[:10]

    rows = list(by.values())
    asks = {k["key"]: k["passed"]["day"] for k in own["kinds"] if "passed" in k}
    tomorrow, later = ((date.fromisoformat(day) + timedelta(days=n)).isoformat() for n in (1, 2))
    for ref in figures.passed(own, rows, later):
        its = asks[by[ref]["kind"]]
        yield ref, its, on(ref, its), True
    for k in own["kinds"]:
        for f in k["fields"]:
            if f["type"] == "rhythm":
                for ref in (x for x in by if by[x]["kind"] == k["key"]):
                    now = figures.stands(own, by[ref], f["key"], day)
                    if now["how"] != "late":
                        yield ref, f["key"], str(now.get("day") or ""), False
                        continue
                    # somebody else's daily walk is noted by nobody: the next time takes the place of the last
                    says, until = by[ref]["fields"].get(f["key"]), on(ref, f.get("until", ""))
                    if rules.weekly(says, day) is None:
                        yield ref, f["key"], str(now["since"]), True
                    else:
                        falls = [
                            d for d in (day, tomorrow) if rules.weekly(says, d) and not (until and until < d)
                        ]
                        yield ref, f["key"], falls[0] if falls else "", False
    listed = {x["key"]: x["records"] for x in figures.lists(own, rows, day)}
    owes: set[str] = set(asks)  # the kinds that say themselves what is still open
    plain: list[tuple[str, str]] = []
    for x in cast("list[OwnList]", [x for x in own["lists"] if "kind" in x]):
        order, where = x.get("order") or [], x.get("where") or []
        if not order or order[0].get("down"):
            continue
        field = order[0]["by"]
        if (
            not isinstance(field, str)
            or not _day(own, x["kind"], field)
            or asks.get(x["kind"], field) != field
        ):
            continue
        if any(w.get("field") == field and w.get("filled") for w in where):
            continue  # what is done, by the day it was done on
        if any(w.get("filled") is False for w in where):
            owes.add(x["kind"])
            yield from ((ref, field, on(ref, field), True) for ref in listed[x["key"]])
        elif where:
            yield from ((ref, field, on(ref, field), False) for ref in listed[x["key"]])
        else:
            plain.extend((ref, field) for ref in listed[x["key"]])
    for ref, key in plain:
        if by[ref]["kind"] not in owes and not _done(own, by[ref], key):
            yield ref, key, on(ref, key), False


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


def _day(own: OwnSet, kind: str, key: str) -> bool:
    return any(k["key"] == kind and _is_day(k, key) for k in own["kinds"])


def _is_day(kind: OwnKind, key: str) -> bool:
    return any(f["key"] == key and f["type"] == "day" for f in kind["fields"])


def _done(own: OwnSet, r: PageRecord, field: str) -> bool:
    """Another day of it is filled: the one it was reached, given or sent on."""
    kind = next(k for k in own["kinds"] if k["key"] == r["kind"])
    return any(r["fields"].get(f["key"]) for f in kind["fields"] if f["type"] == "day" and f["key"] != field)

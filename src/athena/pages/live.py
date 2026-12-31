"""What her words on a page rest on, and which of them still hold."""

from __future__ import annotations

from typing import Any

from athena.contracts import OwnFigureValue, PageLine, PageRecord


def held(rests_on: list[str], records: list[PageRecord], figures: list[OwnFigureValue]) -> dict[str, Any]:
    """What each thing her words rest on is now, by its name; None where it is not there. Kept beside the
    words when they are written."""
    rows = {f"{r['kind']}:{r['key']}": r["fields"] for r in records}
    worked = {f["id"]: f.get("value") for f in figures}
    out: dict[str, Any] = {}
    for ref in rests_on:
        kind, _, rest = ref.partition(":")
        if kind == "figure":
            out[ref] = worked.get(rest)
        elif kind == "value":
            out[ref] = rows.get(ref, {}).get("value")
        elif ref in rows:
            out[ref] = rows[ref]
        else:
            of, _, field_ = ref.rpartition(".")
            out[ref] = rows.get(of, {}).get(field_)
    return out


def standing(
    lines: list[PageLine], records: list[PageRecord], figures: list[OwnFigureValue]
) -> list[PageLine]:
    """Those of her words that still hold; the others are to be written anew and are not shown meanwhile."""
    return [one for one in lines if held(one["rests_on"], records, figures) == one["held"]]

"""One kept project of the study ("Five exams in four weeks", an invented student), which every part not built
yet answers from: her kinds, 31 records, figures, lists, a page and two sentences. Nothing it answers is about
the project that asks, so a view made of it is marked `simulated`."""

from __future__ import annotations

import json
from functools import cache
from importlib import resources
from typing import NotRequired, TypedDict, cast

from athena.contracts import (
    OwnFigureValue,
    OwnListed,
    OwnSet,
    PageActed,
    PageLine,
    PagePromise,
    PageRecord,
    PageRow,
    PageSays,
    PageVersion,
    PageView,
)


class Visit(TypedDict):
    day: str
    turn: int


class Kept(TypedDict):
    sentence: str
    day: str
    began: str
    own: OwnSet
    records: list[PageRecord]
    figures: list[OwnFigureValue]
    lists: list[OwnListed]
    passed: list[str]
    promise: PagePromise
    says: PageSays
    lines: NotRequired[list[PageLine]]
    visit: NotRequired[Visit]  # the last one before this


@cache
def _text(name: str) -> str:
    return resources.files("athena").joinpath("pages", "example", name).read_text(encoding="utf-8")


def case() -> Kept:
    """The kept project, a copy of its own for each caller."""
    return cast(Kept, json.loads(_text("exam.json")))


def html() -> str:
    """The body she wrote for it, without the frame."""
    return _text("exam.html")


def drawings() -> dict[str, str]:
    """It has none: where its scene would be stands the project's name over a line of light."""
    return {}


def version() -> PageVersion:
    from hashlib import sha256

    kept, code = case(), html().encode()
    return {
        "n": 1,
        "kind": "picture",
        "day": kept["day"],
        "by": "athena",
        "asked": "",
        "code": sha256(code).hexdigest(),
        "bytes": len(code),
        "promise": kept["promise"],
        "found": [],
        "read": [],
        "used": True,
    }


def view(space_id: str) -> PageView:
    kept = case()
    return {
        "space_id": space_id,
        "state": "in_use",
        "own": kept["own"],
        "figures": kept["figures"],
        "lists": kept["lists"],
        "passed": kept["passed"],
        "version": version(),
        "says": kept["says"],
        "began": kept["began"],
        "simulated": True,
    }


def put(row: PageRow) -> PageRecord:
    """The kept record with the row's fields laid over it, or a new one: how a press looks when it is kept."""
    kept = case()
    ref = (row["kind"], row["key"])
    found = next((r for r in kept["records"] if (r["kind"], r["key"]) == ref), None)
    fields = {**(found["fields"] if found else {}), **row.get("fields", {})}
    out: PageRecord = {
        "kind": row["kind"],
        "key": row["key"],
        "fields": {f: v for f, v in fields.items() if f not in row.get("empty", ())},
        "source": found["source"] if found else {"origin": "person", "day": kept["day"]},
        "changed": kept["day"],
        "turn": 1,
    }
    guessed = [
        f
        for f in (found["guessed"] if found and "guessed" in found else [])
        if f not in row.get("fields", {})
    ]
    if guessed:
        out["guessed"] = guessed
    if found:
        out["was"] = [{"day": found["changed"], "turn": found["turn"], "fields": found["fields"]}]
    return out


def acted(change: int, rows: list[PageRecord], removed: list[str]) -> PageActed:
    kept = case()
    return {
        "change": change,
        "rows": rows,
        "removed": removed,
        "figures": kept["figures"],
        "lists": kept["lists"],
        "passed": kept["passed"],
    }

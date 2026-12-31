"""One kept project of the study ("Five exams in four weeks", an invented student), which the engine that asks
nobody answers from, and which a test or a script can put in the place of every project's page (`stand_in`):
her kinds, 31 records, figures, lists, a page and two sentences. Nothing it answers is about the project that
asks, so a view made of it is marked `simulated`."""

from __future__ import annotations

import json
from collections.abc import Callable
from functools import cache
from importlib import resources
from typing import Any, NotRequired, TypedDict, cast

from athena.contracts import (
    OwnFigureValue,
    OwnListed,
    OwnSet,
    PageActBody,
    PageActed,
    PageCheckedBody,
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


def stand_in(patch: Callable[[Any, str, Any], None]) -> None:
    """Every project has this one's page, for a test of the frame or a script that tries it: `patch` is
    `setattr`, or a test's own that takes it back."""
    from athena.pages import run, store, versions

    def every(_daemon: Any, _space: str) -> list[PageVersion]:
        return [version()]

    def html_of(_daemon: Any, _space: str, _n: int) -> str:
        return html()

    def drawn(_daemon: Any, _space: str, _n: int) -> dict[str, str]:
        return drawings()

    def lines(_daemon: Any, _space: str, _n: int) -> list[PageLine]:
        return case().get("lines", [])

    def seen(_daemon: Any, space_id: str) -> PageView:
        return view(space_id)

    def act(_daemon: Any, _space: str, body: PageActBody) -> PageActed:
        rows = [put(row) for row in (*body.get("put", []), *body.get("keep", []))]
        return acted(1, rows, body.get("remove", []))

    def undo(_daemon: Any, _space: str, n: int) -> PageActed:
        return acted(n, [], [])

    def use(_daemon: Any, space_id: str, _n: int) -> PageView:
        return view(space_id)

    parts = {"every": every, "html": html_of, "drawings": drawn, "lines": lines, "use": use}
    for name, given in parts.items():
        patch(versions, name, given)
    for name, stands in (("view", seen), ("act", act), ("undo", undo)):
        patch(store, name, stands)

    def checked(_daemon: Any, space_id: str, _n: int, _body: PageCheckedBody) -> PageView:
        return view(space_id)

    patch(run, "checked", checked)

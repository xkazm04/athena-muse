"""Filling a page from what the person said, and after the signature from what they let her read. W1.7 builds
it."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from athena.buildup.trade import Missing
from athena.calls import Call
from athena.contracts import Fill, FillAsk, OwnSet, PageRow
from athena.pages import kept

if TYPE_CHECKING:
    from athena.app import Daemon


@dataclass(frozen=True)
class Filled:
    #: What the person said themselves, and what is a draft of hers: the same record may stand in both, each
    #: with its own fields (`own.kinds.put_own` with the origin "person", then "model").
    told: list[PageRow]
    drafted: list[PageRow]
    #: "kind:key" -> field -> the trade this draft is usual in.
    usual: Mapping[str, Mapping[str, str]] = field(default_factory=dict)
    asks: list[FillAsk] = field(default_factory=list)
    #: What still does not fit the set after it went back once, a line each.
    left: list[str] = field(default_factory=list)


def rows(call: Call, talk: str, own: OwnSet, day: str, missing: list[Missing]) -> Filled:
    """The first records from the talk: one call of the writer (surface `fill`), sent back once with what
    does not fit the set (W1.7)."""
    return Filled([], [])


def view(daemon: Daemon, space_id: str) -> Fill:
    """Where filling the page stands, part by part (W1.7)."""
    case = kept.case()
    counts = {k["key"]: [r for r in case["records"] if r["kind"] == k["key"]] for k in case["own"]["kinds"]}
    return {
        "space_id": space_id,
        "state": "done",
        "parts": [
            {
                "kind": kind,
                "state": "filled",
                "lines": len(records),
                "assumed": sum("guessed" in r for r in records),
            }
            for kind, records in counts.items()
        ],
        "asks": [],
        "change": 1,
        "started": case["began"],
        "ended": case["began"],
        "simulated": True,
    }


def start(daemon: Daemon, space_id: str) -> Fill:
    """Begins to read what the person signed for, as one line one Undo takes back, and answers at once; what
    comes of it is told by `fill_changed` (W1.7)."""
    return view(daemon, space_id)


def stop(daemon: Daemon, space_id: str) -> Fill:
    """Ends it; what is in stays (W1.7)."""
    return {**view(daemon, space_id), "state": "stopped"}


def sign(daemon: Daemon, space_id: str) -> None:
    """What stands becomes valid with the signature, and the sources it names are read; called by the
    build-up when it is signed (W1.7)."""

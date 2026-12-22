"""A record written in a need (LIFECYCLE.md §2): kept at once, whatever its kind, since nothing leaves this
computer and the need is thrown away; marked assumed unless its figures stand in the words it is said to
come from.

The daemon decides the mark, not the model. `source` only says where to look: `you`, the person's own
words in this need (typed, pasted or picked), or `read`, what this turn read from a page or an app. A
record holds up when every figure of it is there, or, holding no figure, when every claim of it is."""

from __future__ import annotations

import copy
import json
import re
from typing import TYPE_CHECKING, Any

from athena.browser.actions import Dispatched
from athena.contracts import RecordOrigin, tool_event
from athena.records import actions as records
from athena.records.kinds import KINDS
from athena.report.compute import ASSUMED

if TYPE_CHECKING:
    from athena.app import Daemon

#: Fields that place a reading or a line, so their numbers are no claim of the source's.
_PLACING = frozenset(("lat", "lon", "order"))
#: Fields that hold a choice, a time, a key or a label of the writer's own: no claim to look for.
_NOT_CLAIMS = frozenset(
    {
        "status",
        "state",
        "holds",
        "channel",
        "answer",
        "plan",
        "at",
        "measured_at",
        "starts_at",
        "ends_at",
        "received_at",
        "made_at",
        "due",
        "last_at",
        "url",
        "key",
        "metric",
        "unit",
        "currency",
        "event_key",
        "creator_key",
        "track_key",
        "thread_key",
        "file_id",
        "list",
        "when",
    }
)
_PLAIN = re.compile(r"\d+(?:\.\d+)?")
_GROUPED = re.compile(r"\d{1,3}(?:[ ,\u00a0\u202f]\d{3})+(?:\.\d+)?")
_SCALED = re.compile(r"(\d+(?:\.\d+)?)([kKmM])(?!\w)")


def numbers_in(text: str) -> set[float]:
    """Every number a text holds, read generously: plain, grouped by thousands, or with k or m."""
    found = {float(n) for n in _PLAIN.findall(text)}
    found |= {float(re.sub(r"[ ,\u00a0\u202f]", "", n)) for n in _GROUPED.findall(text)}
    found |= {float(n) * (1_000 if s in "kK" else 1_000_000) for n, s in _SCALED.findall(text)}
    return {round(n, 6) for n in found}


def _leaves(value: Any, field: str = "") -> list[tuple[str, Any]]:
    if isinstance(value, dict):
        return [leaf for k, v in value.items() for leaf in _leaves(v, str(k))]
    if isinstance(value, list):
        return [leaf for v in value for leaf in _leaves(v, field)]
    return [(field, value)]


def holds(body: Any, text: str) -> bool:
    """Whether `text` holds what the record says: every figure in it, or, with none, every claim."""
    leaves = _leaves(body)
    figures = [
        round(float(v), 6)
        for f, v in leaves
        if isinstance(v, int | float) and not isinstance(v, bool) and f not in _PLACING
    ]
    if figures:
        there = numbers_in(text)
        return all(n in there for n in figures)
    folded = " ".join(text.casefold().split())
    claims = [
        " ".join(v.casefold().split())
        for f, v in leaves
        if isinstance(v, str) and f not in _NOT_CLAIMS and v.strip()
    ]
    return bool(claims) and all(claim in folded for claim in claims)


def origin_of(
    daemon: Daemon, space_id: str, body: Any, source: Any, read: list[tuple[str, str]]
) -> RecordOrigin:
    """Where a need's record came from: the person, what was read, or else assumed."""
    if source == "you":
        typed, picked = daemon.conversation.persons(space_id)
        if holds(body, "\n".join([*typed, *picked])):
            return {"kind": "person", "ref": "you"}
    elif source == "read":
        for where, text in read:
            if holds(body, text):
                return {"kind": "app" if where.startswith("an answer from") else "site", "ref": where}
    return {"kind": ASSUMED["kind"], "ref": ASSUMED["ref"]}


def tool() -> dict[str, Any]:
    """`record_put` as a need is offered it: any kind, at once, with where its figures came from."""
    out = copy.deepcopy(records.TOOLS["record_put"])
    function = out["function"]
    function["description"] = (
        "Keep a figure or a fact for this need's page: a new record, or a new revision of one with the "
        "same key. Every kind is kept at once, with no signature. The page marks it assumed unless "
        "`source` says where its figures stand and they are there."
    )
    function["parameters"]["properties"]["source"] = {
        "type": "string",
        "enum": ["you", "read"],
        "description": "`you`: the figures are in the person's own words here. `read`: you read them "
        "from a page or an app this turn. Leave it out when you assumed or estimated them.",
    }
    return out


def put(daemon: Daemon, space_id: str, args: dict[str, Any], read: list[tuple[str, str]]) -> Dispatched:
    """One `record_put` in a need. The need keeps the kind from now on, so its parts, and the project
    Keep makes of it, read the record."""
    kind, body, key = args.get("kind"), args.get("body"), args.get("key")
    if kind not in KINDS:
        return Dispatched(
            f"There is no record kind {str(kind)[:40]!r}; the kinds are {', '.join(KINDS)}.", refused=True
        )
    if isinstance(body, str):  # an engine that sends an object as JSON text
        try:
            body = json.loads(body)
        except ValueError:
            body = None
    origin = origin_of(daemon, space_id, body, args.get("source"), read)
    kept = daemon.records.kinds(space_id)
    if kind not in kept:
        daemon.records.set_kinds(space_id, {"kinds": [*kept, kind]})
    done = records.put_as(
        daemon,
        space_id,
        kind,
        body,
        key=key if isinstance(key, str) else None,
        finds=frozenset(KINDS),
        origin=origin,
    )
    if done.refused:
        if kind not in kept:
            daemon.records.set_kinds(space_id, {"kinds": list(kept)})
        return Dispatched(done.refused, refused=True)
    what = done.label.removeprefix("Keep: ")
    mark = "The page marks it assumed." if origin == ASSUMED else "Its figures are the source's."
    return Dispatched(f"Kept {what}. {mark}", [tool_event("record_put", f"Noted {what}")])

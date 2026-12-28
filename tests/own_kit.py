"""What the tests of a project's own kinds share: an invented pottery, a day that can be moved, and lines of
what was done (`pages.store.open_change` keeps none until the page is built)."""

from __future__ import annotations

import json
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

import pytest

from athena import clock
from athena.app import Daemon
from athena.contracts import OwnSet, PageBy, PageRecord, PageRow
from athena.own import kinds

DAY = "2027-01-11"


def pottery() -> OwnSet:
    return {
        "rev": 0,
        "language": "en",
        "kinds": [
            {
                "key": "glaze",
                "name": "glaze",
                "plural": "glazes",
                "title": "name",
                "fields": [
                    {"key": "name", "label": "name", "type": "words"},
                    {"key": "lead", "label": "is there lead in it", "type": "words", "careful": True},
                ],
            },
            {
                "key": "kiln",
                "name": "firing",
                "plural": "firings",
                "title": "name",
                "fields": [
                    {"key": "name", "label": "what", "type": "words"},
                    {"key": "pieces", "label": "pieces", "type": "number"},
                    {"key": "on", "label": "day", "type": "day"},
                    {"key": "glaze", "label": "glaze", "type": "link", "kind": "glaze"},
                    {
                        "key": "state",
                        "label": "how it went",
                        "type": "choice",
                        "choices": ["not fired yet", "fired", "broken"],
                        "start": "not fired yet",
                    },
                ],
                "passed": {"day": "on", "asks": "Was {title} fired?", "field": "state"},
            },
        ],
        "values": [
            {"key": "limit", "label": "places in the kiln", "type": "number"},
            {"key": "sold", "label": "sold so far", "type": "number"},
        ],
        "figures": [
            {
                "key": "pieces",
                "label": "pieces in all",
                "says": "The pieces of every firing.",
                "rule": {"sum": "kiln", "of": ["pieces"]},
            },
            {
                "key": "room",
                "label": "room left",
                "says": "The places in the kiln without the pieces of every firing.",
                "states": {
                    "known": "Room for {n} more",
                    "zero": "It is full",
                    "under": "{n} too many",
                    "unknown": "Nobody has said how much goes in",
                },
                "rule": {"minus": [{"value": "limit"}, "pieces"]},
            },
        ],
        "lists": [
            {
                "key": "to_fire",
                "label": "Not fired yet",
                "kind": "kiln",
                "where": [{"field": "state", "is": "not fired yet"}],
                "order": [{"by": "on"}],
                "states": {"known": "{n} to fire", "zero": "All fired"},
            }
        ],
    }


def on(monkeypatch: pytest.MonkeyPatch, day: str, hour: int = 10) -> None:
    """The clock of the test stands on that day."""
    at = datetime.fromisoformat(f"{day}T{hour:02}:00:00").replace(tzinfo=UTC)
    monkeypatch.setattr(clock, "now", lambda: at)


def line(daemon: Daemon, space: str, by: PageBy = "person", words: str = "") -> int:
    """One more line of what was done, as the page opens it."""
    n = int(daemon.store.query("SELECT COALESCE(MAX(n), 0) + 1 FROM page_changes")[0][0])
    daemon.store.run(
        "INSERT INTO page_changes(space_id, n, by, words, touched, day) VALUES (?,?,?,?,?,?)",
        (space, n, by, words, json.dumps([]), clock.now().date().isoformat()),
    )
    return n


def made(daemon: Daemon, own: OwnSet | None = None) -> str:
    """The pottery, with nothing in it yet."""
    space = daemon.spaces.create({"name": "Pottery"})["id"]
    kinds.put_set(daemon, space, own or pottery(), by="athena", words="", change=line(daemon, space))
    return space


def put(
    daemon: Daemon,
    space: str,
    ref: str,
    fields: dict[str, Any] | None = None,
    *,
    origin: str = "person",
    by: PageBy = "person",
    empty: Sequence[str] = (),
    was: dict[str, Any] | None = None,
    change: int = 0,
) -> PageRecord:
    """One press on one record, on a line of its own."""
    kind, _, key = ref.partition(":")
    row: PageRow = {"kind": kind, "key": key}
    if fields is not None:
        row["fields"] = fields
    if empty:
        row["empty"] = list(empty)
    if was is not None:
        row["was"] = was
    [out] = kinds.put_own(
        daemon, space, [row], by=by, origin=origin, change=change or line(daemon, space, by)
    )
    return out


def held(daemon: Daemon, space: str, day: str | None = None) -> dict[str, dict[str, Any]]:
    return {f"{r['kind']}:{r['key']}": r["fields"] for r in kinds.records(daemon, space, day=day)}

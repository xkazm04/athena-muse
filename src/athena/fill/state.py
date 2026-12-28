"""How far a filling came, in the table `fills`: one row a project, kept after each step, so that what ends in
the middle goes on from there."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Literal, NotRequired, TypedDict

from athena import clock
from athena.fill import talk as talks
from athena.own.past import day_of
from athena.store import Store

#: What stands for a file that was read to its end.
WHOLE = -1


class Waits(TypedDict):
    """What only the person can say is so, as it is kept; `view` adds how it is called (`FillSure`)."""

    record: str
    field: str
    says: Any
    origin: str
    at: NotRequired[str]
    why: Literal["relied", "differs"]


@dataclass
class Row:
    state: str  # running, done, stopped
    body: dict[str, Any]
    change: int | None
    started: str
    ended: str | None = None
    undone: bool = False  # its line was taken back


def fresh(talk: str, missing: list[Any], kept_from: list[Any] | None = None) -> dict[str, Any]:
    """`kept_from`: who must not know of what, by the promise made with this talk; `put`: the first records
    are in; `read`: the second reader is done; `held` waits for it, with its `places`; `files`: how far each
    was read; `sure`: what only the person can say is so."""
    return {
        "run": "",
        "talk": talk,
        "missing": missing,
        "kept_from": kept_from or [],
        "put": False,
        "read": False,
        "held": [],
        "places": {},
        "files": {},
        "cut": [],
        "sure": [],
        "failed": None,
    }


def get(store: Store, space_id: str) -> Row | None:
    rows = store.query(
        "SELECT f.*, (SELECT undone FROM page_changes c WHERE c.space_id = f.space_id AND c.n = f.change)"
        " AS undone FROM fills f WHERE f.space_id = ?",
        (space_id,),
    )
    if not rows:
        return None
    r = rows[0]
    return Row(r["state"], json.loads(r["body"]), r["change"], r["started"], r["ended"], bool(r["undone"]))


def put(store: Store, space_id: str, now: Row) -> None:
    store.run(
        "INSERT INTO fills(space_id, state, body, change, started, ended) VALUES (?,?,?,?,?,?)"
        " ON CONFLICT(space_id) DO UPDATE SET state = excluded.state, body = excluded.body,"
        " change = excluded.change, started = excluded.started, ended = excluded.ended",
        (space_id, now.state, json.dumps(now.body, ensure_ascii=False), now.change, now.started, now.ended),
    )


def take_back(store: Store, space_id: str, line: int) -> None:
    """Says in the list of what was done that this line was taken back."""
    store.run(
        "UPDATE page_changes SET undone = ? WHERE space_id = ? AND n = ?",
        (day_of(clock.now_iso()), space_id, line),
    )


def talk(store: Store, space_id: str) -> str:
    """What was said when the project was built up; "" for one that never was."""
    rows = store.query(
        "SELECT body FROM buildups WHERE space_id = ? ORDER BY updated DESC, rowid DESC LIMIT 1", (space_id,)
    )
    return talks.of(json.loads(rows[0]["body"])) if rows else ""

"""Envelopes waiting to reach another person (ADR 0066): table ``people_outbox``, one row per
recipient. ``body`` is the whole signed envelope as JSON, so a row can be delivered or bundled as it
is. A row is ``waiting`` until the overlay confirms it (``delivered``), finds nobody
(``unreachable``) or is told no (``refused``); a bundle drains what is waiting.
"""

from __future__ import annotations

import json
from typing import Any, cast

from athena import clock
from athena.people.wire import Envelope
from athena.store import Store

STATES = ("waiting", "delivered", "unreachable", "refused")


def enqueue(store: Store, env: Envelope, to_fp: str) -> None:
    """File ``env`` for ``to_fp``; filing it twice for the same person changes nothing."""
    store.run(
        "INSERT OR IGNORE INTO people_outbox (envelope_id, share_id, to_fp, type, state, body, created) "
        "VALUES (?, ?, ?, ?, 'waiting', ?, ?)",
        (
            env["id"],
            env["share_id"],
            to_fp,
            env["type"],
            json.dumps(env, separators=(",", ":"), ensure_ascii=False),
            clock.now_iso(),
        ),
    )


def pending(
    store: Store, *, to_fp: str | None = None, share_id: str | None = None, state: str = "waiting"
) -> list[tuple[str, Envelope]]:
    """``(to_fp, envelope)`` in the order filed."""
    sql = "SELECT to_fp, body FROM people_outbox WHERE state = ?"
    args: list[Any] = [state]
    if to_fp is not None:
        sql += " AND to_fp = ?"
        args.append(to_fp)
    if share_id is not None:
        sql += " AND share_id = ?"
        args.append(share_id)
    rows = store.query(sql + " ORDER BY rowid", tuple(args))
    return [(str(r["to_fp"]), cast(Envelope, json.loads(r["body"]))) for r in rows]


def mark(store: Store, envelope_id: str, to_fp: str, state: str) -> bool:
    """Move one row to ``state``; False when there is no such row."""
    if state not in STATES:
        raise ValueError(f"unknown outbox state {state!r}")
    return (
        store.run(
            "UPDATE people_outbox SET state = ? WHERE envelope_id = ? AND to_fp = ?",
            (state, envelope_id, to_fp),
        )
        > 0
    )

"""Envelopes waiting to reach another person (ADR 0066): table ``people_outbox``, one row per
recipient. ``body`` is the whole signed envelope as JSON, so a row can be delivered or bundled as it
is.

A row is ``waiting`` until the overlay confirms it or a bundle carries it (``delivered``), or the far
side says no (``refused``, its refusal's ``error`` kept). A try over the overlay that found nobody
leaves the row ``waiting`` with the failure in ``error``: it is tried again, a bundle still carries it,
and the outbox answer reads it ``unreachable``, so "could not reach" is never mistaken for "refused".

A bundle is the disclosure: a row put in one is ``delivered`` (``remove_member`` counts what a person
holds from delivered rows). ``take`` with ``again`` marks the delivered rows ``again`` once, at the
start of a series, so a lost bundle can be made anew and split into parts like the first; the far side
skips what it already has, by id.

``on_enqueue`` lets the overlay deliverer hear that a row was filed (a nudge), so it need not wait for
its next round.
"""

from __future__ import annotations

import json
import threading
import weakref
from collections.abc import Callable
from typing import Any, cast

from athena import clock
from athena.people.envelope import size_of
from athena.people.wire import BUNDLE_MAX_BYTES, Envelope, EnvelopeType, OutboxItem
from athena.store import Store

STATES = ("waiting", "delivered", "unreachable", "refused")
#: A bundle's own bytes around its envelopes (``bundle.export``'s kind, version and brackets), kept clear.
BUNDLE_OVERHEAD = 256

_NUDGES: weakref.WeakKeyDictionary[Store, Callable[[], None]] = weakref.WeakKeyDictionary()
_NUDGES_LOCK = threading.Lock()


def on_enqueue(store: Store, nudge: Callable[[], None] | None) -> None:
    """``nudge`` is called whenever a row is filed in ``store`` (None stops it). It must not block: it
    runs in the filing thread, often inside its transaction."""
    with _NUDGES_LOCK:
        if nudge is None:
            _NUDGES.pop(store, None)
        else:
            _NUDGES[store] = nudge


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
    with _NUDGES_LOCK:
        nudge = _NUDGES.get(store)
    if nudge is not None:
        nudge()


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


def mark(store: Store, envelope_id: str, to_fp: str, state: str, error: str | None = None) -> bool:
    """Move one row to ``state`` (``error``: a refusal's word, kept with a ``refused`` row); False when
    there is no such row."""
    if state not in STATES or state == "unreachable":
        raise ValueError(f"unknown outbox state {state!r}")
    return (
        store.run(
            "UPDATE people_outbox SET state = ?, error = ?, again = NULL WHERE envelope_id = ? AND to_fp = ?",
            (state, error, envelope_id, to_fp),
        )
        > 0
    )


def failed(store: Store, envelope_id: str, to_fp: str, why: str) -> None:
    """A try that found nobody: the row stays waiting, and reads ``unreachable`` from now on."""
    store.run(
        "UPDATE people_outbox SET error = ? WHERE envelope_id = ? AND to_fp = ? AND state = 'waiting'",
        (why, envelope_id, to_fp),
    )


def items(store: Store) -> list[OutboxItem]:
    """Every row, in the order filed, as the outbox answer shows it."""
    rows = store.query("SELECT envelope_id, to_fp, type, state, error FROM people_outbox ORDER BY rowid")
    out: list[OutboxItem] = []
    for r in rows:
        state = str(r["state"])
        if state == "waiting" and r["error"] is not None:
            state = "unreachable"
        out.append(
            OutboxItem(
                envelope_id=str(r["envelope_id"]),
                to_fp=str(r["to_fp"]),
                type=cast(EnvelopeType, r["type"]),
                state=cast(Any, state),
            )
        )
    return out


#: A row a bundle may still carry: nothing goes again to someone gone from the share, but the word
#: that they were removed.
_LIVE = (
    "NOT (o.type != 'remove' AND EXISTS (SELECT 1 FROM people_members m WHERE m.share_id = o.share_id "
    "AND m.fp = o.to_fp AND m.state IN ('removed', 'left')))"
)


def take(
    store: Store, *, to_fp: str | None = None, again: bool = False, limit: int | None = None
) -> tuple[list[Envelope], bool]:
    """What a bundle carries now: every waiting row (for ``to_fp`` alone when given), once each by id, in
    the order filed, up to ``limit`` bytes (by default ``BUNDLE_MAX_BYTES``); each row taken is
    ``delivered``. The answer says whether more waits for a next part. ``again`` takes the delivered
    rows too: it marks them once, at the start of a series (when none is marked), so a second call,
    with or without it, takes the next part rather than starting over."""
    scope, args = (f"{_LIVE} AND o.to_fp = ?", (to_fp,)) if to_fp is not None else (_LIVE, ())
    with store.tx() as db:
        started = db.execute(f"SELECT 1 FROM people_outbox o WHERE o.again = 1 AND {scope}", args).fetchone()
        if again and started is None:
            db.execute(
                f"UPDATE people_outbox AS o SET again = 1 WHERE o.state = 'delivered' AND {scope}", args
            )
        rows = db.execute(
            "SELECT o.envelope_id, o.to_fp, o.body FROM people_outbox o "
            f"WHERE (o.state = 'waiting' OR o.again = 1) AND {scope} ORDER BY o.rowid",
            args,
        ).fetchall()
        chosen: dict[str, Envelope] = {}
        room = (BUNDLE_MAX_BYTES if limit is None else limit) - BUNDLE_OVERHEAD
        more = False
        for row in rows:
            env_id = str(row["envelope_id"])
            if env_id in chosen:
                continue
            env = cast(Envelope, json.loads(row["body"]))
            size = size_of(env) + 1  # its comma
            if size > room:
                more = True
                break
            room -= size
            chosen[env_id] = env
        for row in rows:
            if str(row["envelope_id"]) in chosen:
                db.execute(
                    "UPDATE people_outbox SET state = 'delivered', error = NULL, again = NULL "
                    "WHERE envelope_id = ? AND to_fp = ?",
                    (row["envelope_id"], row["to_fp"]),
                )
    return list(chosen.values()), more

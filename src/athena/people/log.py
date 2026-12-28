"""Every envelope of a shared project, once (ADR 0066, ADR 0070): table ``people_log``, and how far each
author's stream stands here (``people_heads``).

An envelope is **placed** when it had its effect or was judged to have none: it takes the next ``turn``
of this copy, so ``turn`` order is the order things happened here, and on the owner's side it is the
order everyone else is sent them in: nothing arrives before what it was written after. A state is
``applied``, or ``refused`` (it asked what its author may not, so it counts for nothing, and still keeps
its place). One that came ahead of a missing one is ``held``, with no turn, until the missing one came.

A **head** says what is here of one author: the highest number with none missing, and a digest over the
ids of everything placed. Two copies whose heads agree hold the same envelopes. The digest is what
number alone cannot tell: an install restored from a backup writes other envelopes under numbers it
used before, and both are its author's own words, so both are kept, and a differing digest makes the
two sides trade that author's stream again until they agree.

A missing one may be nowhere any more: it was on its way when its author's computer was lost, and the
backup is older. Only its author can know that, and closes the gap with empty envelopes (``fill``).
"""

from __future__ import annotations

import hashlib
import json
import sqlite3
from typing import Literal, NamedTuple, cast

from athena import clock
from athena.people import envelope
from athena.people.keys import Keys
from athena.people.wire import HELD_MAX, SEQ_MAX, Envelope, EnvelopeType
from athena.store import Store

State = Literal["applied", "refused"]
NOTHING = "0" * 16


class Head(NamedTuple):
    top: int
    ids: str  # 64 bits, hex: the XOR of each placed envelope's id digest


EMPTY = Head(0, NOTHING)


def _mark(envelope_id: str) -> int:
    return int.from_bytes(hashlib.sha256(envelope_id.encode("utf-8")).digest()[:8], "big")


def _with(ids: str, *envelope_ids: str) -> str:
    value = int(ids, 16)
    for envelope_id in envelope_ids:
        value ^= _mark(envelope_id)
    return f"{value:016x}"


def head(store: Store, share_id: str, author_fp: str) -> Head:
    rows = store.query(
        "SELECT top, ids FROM people_heads WHERE share_id = ? AND author_fp = ?", (share_id, author_fp)
    )
    return Head(int(rows[0]["top"]), str(rows[0]["ids"])) if rows else EMPTY


def heads(store: Store, share_id: str) -> dict[str, Head]:
    rows = store.query("SELECT author_fp, top, ids FROM people_heads WHERE share_id = ?", (share_id,))
    return {str(r["author_fp"]): Head(int(r["top"]), str(r["ids"])) for r in rows}


def ids_to(store: Store, share_id: str, author_fp: str, top: int) -> str:
    """The digest over this author's envelopes placed here up to number ``top``."""
    here = head(store, share_id, author_fp)
    if top >= here.top:
        return here.ids
    later = store.query(
        "SELECT envelope_id FROM people_log WHERE share_id = ? AND author_fp = ? AND seq > ? "
        "AND turn IS NOT NULL",
        (share_id, author_fp, top),
    )
    return _with(here.ids, *(str(r["envelope_id"]) for r in later))


def placed(store: Store, envelope_id: str) -> bool:
    return bool(
        store.query("SELECT 1 FROM people_log WHERE envelope_id = ? AND turn IS NOT NULL", (envelope_id,))
    )


def place(store: Store, env: Envelope, state: State, item: str | None = None) -> None:
    """Give a verified envelope its turn (one that was held gets it now) and move its author's head."""
    share_id, fp = env["share_id"], env["author_fp"]
    with store.tx() as db:
        turn = db.execute(
            "SELECT COALESCE(MAX(turn), 0) + 1 FROM people_log WHERE share_id = ? AND turn IS NOT NULL",
            (share_id,),
        ).fetchone()[0]
        db.execute(
            "INSERT INTO people_log (envelope_id, share_id, author_fp, seq, type, state, turn, item, "
            "envelope, received) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (envelope_id) DO UPDATE "
            "SET state = excluded.state, turn = excluded.turn, item = excluded.item",
            (
                env["id"],
                share_id,
                fp,
                env["seq"],
                env["type"],
                state,
                turn,
                item,
                envelope.dump(env),
                clock.now_iso(),
            ),
        )
        was = head(store, share_id, fp)
        db.execute(
            "INSERT INTO people_heads (share_id, author_fp, top, ids) VALUES (?, ?, ?, ?) "
            "ON CONFLICT (share_id, author_fp) DO UPDATE SET top = excluded.top, ids = excluded.ids",
            (share_id, fp, max(was.top, env["seq"]), _with(was.ids, env["id"])),
        )


def write(
    store: Store,
    keys: Keys,
    share_id: str,
    kind: EnvelopeType,
    body: dict[str, object],
    item: str | None = None,
) -> Envelope:
    """The next envelope of this side's own stream, placed as it is signed."""
    with store.tx():
        seq = head(store, share_id, keys.fingerprint).top + 1
        env = envelope.make(keys, type=kind, share_id=share_id, seq=seq, body=body)
        place(store, env, "applied", item)
    return env


def fill(store: Store, keys: Keys, share_id: str, seq: int) -> None:
    """This side's own envelope number ``seq`` came back to it, and the ones before it are lost: place empty
    ones under their numbers, so that nobody waits for them. Should a lost one turn up after all, the two
    under one number are kept, like any other two."""
    with store.tx():
        for n in range(head(store, share_id, keys.fingerprint).top + 1, seq):
            env = envelope.make(keys, type="gone", share_id=share_id, seq=n, body={})
            place(store, envelope.husk(env), "applied")


def ahead(store: Store, share_id: str) -> list[sqlite3.Row]:
    """The first envelope of each author that waits here for a missing one."""
    return store.query(
        "SELECT author_fp, MIN(seq) AS seq, envelope FROM people_log WHERE share_id = ? AND turn IS NULL "
        "GROUP BY author_fp",
        (share_id,),
    )


def hold(store: Store, env: Envelope, *, refused: bool, until: str | None = None) -> bool:
    """Keep an envelope that came ahead of a missing one, with the owner's verdict on it, or one that has to
    wait ``until`` this copy knows a person (their fingerprint, kept as the item it is about). False when
    ``HELD_MAX`` of its author's wait already: it is left for the next exchange, which starts from what
    is missing, so nobody can fill this computer with envelopes for a gap that never closes."""
    share_id, fp = env["share_id"], env["author_fp"]
    with store.tx() as db:
        waiting = db.execute(
            "SELECT COUNT(*) FROM people_log WHERE share_id = ? AND author_fp = ? AND turn IS NULL",
            (share_id, fp),
        ).fetchone()[0]
        if waiting >= HELD_MAX:
            return False
        db.execute(
            "INSERT OR IGNORE INTO people_log (envelope_id, share_id, author_fp, seq, type, state, turn, "
            "item, envelope, received) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)",
            (
                env["id"],
                share_id,
                fp,
                env["seq"],
                env["type"],
                "held_refused" if refused else "held",
                until,
                envelope.dump(env),
                clock.now_iso(),
            ),
        )
    return True


def released(store: Store, share_id: str, author_fp: str) -> tuple[Envelope, bool] | None:
    """The first held envelope of this author with nothing missing before it any more and nobody to wait
    for, and whether the owner refused it."""
    rows = store.query(
        "SELECT envelope, state FROM people_log WHERE share_id = ? AND author_fp = ? AND turn IS NULL "
        "AND seq <= ? AND (item IS NULL OR item IN (SELECT fp FROM people_members WHERE share_id = ?)) "
        "ORDER BY seq, envelope_id LIMIT 1",
        (share_id, author_fp, head(store, share_id, author_fp).top + 1, share_id),
    )
    if not rows:
        return None
    return cast(Envelope, json.loads(rows[0]["envelope"])), rows[0]["state"] == "held_refused"


def tags(store: Store, share_id: str, author_fp: str, top: int = SEQ_MAX) -> dict[str, str]:
    """``{tag: envelope id}`` of everything of this author placed here up to number ``top``: the exact
    list two copies compare when their digests differ."""
    rows = store.query(
        "SELECT envelope_id FROM people_log WHERE share_id = ? AND author_fp = ? AND seq <= ? "
        "AND turn IS NOT NULL",
        (share_id, author_fp, top),
    )
    return {f"{_mark(str(r['envelope_id'])):016x}": str(r["envelope_id"]) for r in rows}


def of_item(store: Store, share_id: str, item: str) -> list[sqlite3.Row]:
    """The envelopes that carried this item's words."""
    return store.query(
        "SELECT envelope_id, envelope FROM people_log WHERE share_id = ? AND item = ? "
        "AND type IN ('record', 'file')",
        (share_id, item),
    )


def by_author(store: Store, share_id: str, author_fp: str) -> list[sqlite3.Row]:
    """The records this author wrote here, as envelopes."""
    return store.query(
        "SELECT envelope_id, envelope FROM people_log WHERE share_id = ? AND author_fp = ? "
        "AND type = 'record'",
        (share_id, author_fp),
    )


def strip(store: Store, rows: list[sqlite3.Row]) -> None:
    """Drop what these envelopes said, keeping their place and their proof (``envelope.husk``)."""
    with store.tx() as db:
        for row in rows:
            env = cast(Envelope, json.loads(row["envelope"]))
            if not envelope.is_husk(env):
                db.execute(
                    "UPDATE people_log SET envelope = ? WHERE envelope_id = ?",
                    (envelope.dump(envelope.husk(env)), row["envelope_id"]),
                )

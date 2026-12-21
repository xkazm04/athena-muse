"""Every envelope of a shared project, kept verbatim (ADR 0066): table ``people_log``.

Authored and received alike, so the owner can send a new member the whole history with each
envelope still carrying its author's own signature, and so ``next_seq`` needs no outbox row.

Ceremony envelopes (invite, accept) carry ``seq`` 0 and sit outside the per-author stream: ``admit``
checks only their id, and ``history`` and ``next_seq`` never see them, so an invite's id (a
capability) never reaches a new member.

An author's envelopes are applied strictly in ``seq`` order. ``admit`` accepts ``seq == top + 1``
as applied, keeps a later one ``held`` until the gap fills, skips an id already logged, and refuses
another id at an occupied ``(share_id, author_fp, seq)`` as ``replayed`` (a rewound backup).
"""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass, field
from typing import Literal, cast

from athena import clock
from athena.people.wire import Envelope
from athena.store import Store

Verdict = Literal["skipped", "replayed", "accepted"]


@dataclass
class AdmitResult:
    status: Verdict
    ready: list[Envelope] = field(default_factory=list)  # contiguous now, to apply in this order


def _dump(env: Envelope) -> str:
    return json.dumps(env, separators=(",", ":"), ensure_ascii=False)


def _insert(db: sqlite3.Connection, env: Envelope, state: str) -> None:
    db.execute(
        "INSERT INTO people_log (envelope_id, share_id, author_fp, seq, type, state, envelope, received) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (
            env["id"],
            env["share_id"],
            env["author_fp"],
            env["seq"],
            env["type"],
            state,
            _dump(env),
            clock.now_iso(),
        ),
    )


def record_own(store: Store, env: Envelope) -> None:
    """Log an envelope this install authored, as applied."""
    with store.tx() as db:
        _insert(db, env, "applied")


def next_seq(store: Store, share_id: str, author_fp: str) -> int:
    row = store.query(
        "SELECT MAX(seq) AS top FROM people_log WHERE share_id = ? AND author_fp = ? AND seq > 0",
        (share_id, author_fp),
    )[0]
    return int(row["top"] or 0) + 1


def admit(store: Store, env: Envelope) -> AdmitResult:
    """Log a received, already-verified envelope and say what is now ready to apply."""
    with store.tx() as db:
        if db.execute("SELECT 1 FROM people_log WHERE envelope_id = ?", (env["id"],)).fetchone():
            return AdmitResult("skipped")
        share, fp, seq = env["share_id"], env["author_fp"], env["seq"]
        if seq == 0:
            _insert(db, env, "applied")
            return AdmitResult("accepted", [env])
        if db.execute(
            "SELECT 1 FROM people_log WHERE share_id = ? AND author_fp = ? AND seq = ?", (share, fp, seq)
        ).fetchone():
            return AdmitResult("replayed")
        top = (
            db.execute(
                "SELECT MAX(seq) FROM people_log WHERE share_id = ? AND author_fp = ? AND state = 'applied'",
                (share, fp),
            ).fetchone()[0]
            or 0
        )
        if seq != top + 1:  # applied rows are contiguous, so any seq <= top was caught above
            _insert(db, env, "held")
            return AdmitResult("accepted")
        _insert(db, env, "applied")
        ready = [env]
        while True:
            row = db.execute(
                "SELECT envelope_id, envelope FROM people_log "
                "WHERE share_id = ? AND author_fp = ? AND seq = ? AND state = 'held'",
                (share, fp, len(ready) + top + 1),
            ).fetchone()
            if row is None:
                return AdmitResult("accepted", ready)
            db.execute("UPDATE people_log SET state = 'applied' WHERE envelope_id = ?", (row["envelope_id"],))
            ready.append(cast(Envelope, json.loads(row["envelope"])))


def history(store: Store, share_id: str) -> list[Envelope]:
    """Every applied envelope of the share, ordered by (author_fp, seq)."""
    rows = store.query(
        "SELECT envelope FROM people_log WHERE share_id = ? AND state = 'applied' AND seq > 0 "
        "ORDER BY author_fp, seq",
        (share_id,),
    )
    return [cast(Envelope, json.loads(r["envelope"])) for r in rows]

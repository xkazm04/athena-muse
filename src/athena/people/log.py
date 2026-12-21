"""Every envelope of a shared project, kept verbatim (ADR 0066): table ``people_log``.

Authored and received alike, so the owner can send a new member the whole history with each
envelope still carrying its author's own signature, and so ``next_seq`` needs no outbox row.

Ceremony envelopes (invite, accept) carry ``seq`` 0 and sit outside the per-author stream: ``admit``
checks only their id, and ``history`` and ``next_seq`` never see them, so an invite's id (a
capability) never reaches a new member.

An author's envelopes are applied strictly in ``seq`` order. ``admit`` accepts ``seq == top + 1``
as applied, keeps a later one ``held`` until the gap fills, skips an id already logged, and refuses
another id at an occupied ``(share_id, author_fp, seq)`` as ``replayed`` (a rewound backup).

An envelope signed by someone on the roster and refused for what it asks (not allowed, or the project
closed) still takes its place: ``admit(..., refused=True)`` keeps it ``refused``, which holds its seq
and moves the stream on like an applied one but is never applied (one refused while a gap is open
waits as ``held_refused`` and becomes ``refused`` in its turn). The owner passes a refused envelope
on, and ``history`` carries refused rows with the applied ones, so no other side's stream has a gap:
each side judges it again and logs it ``refused`` there. A refused row is never applied anywhere.

``settle`` marks an envelope a hold released that the door then would not apply: ``refused`` when it
asks what is not allowed now (the project closed meanwhile), ``set_aside`` when its author was removed
or had left by its turn. A set-aside row holds its seq too, but stays here: it ends a stream that
nothing follows, so ``history`` leaves it out and nobody else needs it.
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
    refused: list[str] = field(default_factory=list)  # released in their turn, refused when they arrived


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


def admit(store: Store, env: Envelope, *, refused: bool = False) -> AdmitResult:
    """Log a received, already-verified envelope and say what is now ready to apply. ``refused``: the
    door refused it on authority, so it takes its seq and is never applied (a ceremony envelope, seq 0,
    has no seq to take and is not logged)."""
    with store.tx() as db:
        if db.execute("SELECT 1 FROM people_log WHERE envelope_id = ?", (env["id"],)).fetchone():
            return AdmitResult("skipped")
        share, fp, seq = env["share_id"], env["author_fp"], env["seq"]
        if seq == 0:
            if refused:
                return AdmitResult("accepted")
            _insert(db, env, "applied")
            return AdmitResult("accepted", [env])
        if db.execute(
            "SELECT 1 FROM people_log WHERE share_id = ? AND author_fp = ? AND seq = ?", (share, fp, seq)
        ).fetchone():
            return AdmitResult("replayed")
        top = (
            db.execute(
                "SELECT MAX(seq) FROM people_log WHERE share_id = ? AND author_fp = ? "
                "AND state IN ('applied', 'refused', 'set_aside')",
                (share, fp),
            ).fetchone()[0]
            or 0
        )
        if seq != top + 1:  # rows that took their turn are contiguous, so any seq <= top was caught above
            _insert(db, env, "held_refused" if refused else "held")
            return AdmitResult("accepted")
        _insert(db, env, "refused" if refused else "applied")
        done = AdmitResult("accepted", [] if refused else [env])
        turn = seq + 1
        while True:
            row = db.execute(
                "SELECT envelope_id, envelope, state FROM people_log WHERE share_id = ? AND author_fp = ? "
                "AND seq = ? AND state IN ('held', 'held_refused')",
                (share, fp, turn),
            ).fetchone()
            if row is None:
                return done
            if row["state"] == "held_refused":
                db.execute(
                    "UPDATE people_log SET state = 'refused' WHERE envelope_id = ?", (row["envelope_id"],)
                )
                done.refused.append(str(row["envelope_id"]))
            else:
                db.execute(
                    "UPDATE people_log SET state = 'applied' WHERE envelope_id = ?", (row["envelope_id"],)
                )
                done.ready.append(cast(Envelope, json.loads(row["envelope"])))
            turn += 1


def settle(store: Store, envelope_id: str, state: Literal["refused", "set_aside"]) -> None:
    """An envelope a hold released that the door then would not apply: it keeps its seq, unapplied."""
    store.run(
        "UPDATE people_log SET state = ? WHERE envelope_id = ? AND state = 'applied'", (state, envelope_id)
    )


def history(store: Store, share_id: str) -> list[Envelope]:
    """Every applied or refused envelope of the share, ordered by (author_fp, seq): each author's stream
    without a gap up to where it stands. A newcomer judges each one again; what was refused here is
    refused there too."""
    rows = store.query(
        "SELECT envelope FROM people_log WHERE share_id = ? AND state IN ('applied', 'refused') AND seq > 0 "
        "ORDER BY author_fp, seq",
        (share_id,),
    )
    return [cast(Envelope, json.loads(r["envelope"])) for r in rows]

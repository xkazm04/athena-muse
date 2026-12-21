"""Operations (ADR 0056): an action recorded before it is dispatched, and settled after.

A receipt (ADR 0041) says what came of one attempt. An operation is the action itself, keyed by its
logical key, and it says where the action stands right now:

    authorized -> dispatching -> confirmed | refused | uncertain

- A **signed card's run** is one operation keyed by the card's id, `authorized` in the same transaction
  as the person's signature, and ended in the same transaction as its receipt and the card's end.
- A **twin's send** is one operation keyed by its idempotency key (ADR 0035), inside the card's run when
  the person signed it, on its own when the twin sends alone. It is `dispatching` before the message is
  posted (written in the same transaction as the twin's spent allowance, `grant_id`), and ended with
  what the mission records of it.

So an app that closed in the middle of an action leaves a row that says so, and the next start settles
it (`Gate.start`): it is never run again on its own. No transaction is held across the action itself.

`uncertain` is not an end the action may leave by itself: a send that may have gone is begun again only
when the person decides to send it again (`again`), never by a retry.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from typing import Any, Literal

from athena.clock import now_iso
from athena.errors import ApiError
from athena.store import Store

OpState = Literal["authorized", "dispatching", "confirmed", "refused", "uncertain"]
#: The states of an operation a closed app may have left running.
OPEN: tuple[OpState, ...] = ("authorized", "dispatching")
#: What a receipt's outcome makes of an operation's end.
ENDS: dict[str, OpState] = {"ok": "confirmed", "failed": "refused", "unknown": "uncertain"}


def digest(value: Any) -> str:
    """The sha256 of a value's canonical JSON: what an operation was authorized for."""
    return hashlib.sha256(json.dumps(value, sort_keys=True, default=str).encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class Operation:
    key: str
    space_id: str
    action: str
    actor: str
    card_id: str | None
    grant_id: str | None
    digest: str
    state: OpState
    body: dict[str, Any]
    created: str
    updated: str


class Operations:
    """The operations table. Every write joins the caller's transaction when there is one."""

    def __init__(self, store: Store) -> None:
        self._store = store

    def begin(
        self,
        key: str,
        *,
        space_id: str,
        action: str,
        actor: str,
        digest: str,
        card_id: str | None = None,
        grant_id: str | None = None,
        body: dict[str, Any] | None = None,
        again: bool = False,
        state: OpState = "dispatching",
    ) -> None:
        """Records the operation (`state`: `authorized`, or `dispatching` when what leaves the computer
        goes next) before anything goes. A key already ended `refused` is a new attempt of the same
        action; one ended `uncertain` only with `again` (the person decided to try it again); one that
        went or is going now never again (ApiError)."""
        stamp = now_iso()
        with self._store.tx() as db:
            had = db.execute("SELECT state FROM operations WHERE key = ?", (key,)).fetchone()
            if had is not None:
                was = had["state"]
                if was == "confirmed":
                    raise ApiError("bad_request", "It went already, so it is not done again.")
                if was in OPEN:
                    raise ApiError("bad_request", "It is being done right now.")
                if was == "uncertain" and not again:
                    raise ApiError(
                        "bad_request", "It may have gone already, so it is not done again on its own."
                    )
            db.execute(
                "INSERT INTO operations(key, space_id, action, actor, card_id, grant_id, digest, state, body,"
                " created, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET"
                " space_id = excluded.space_id, action = excluded.action, actor = excluded.actor,"
                " card_id = excluded.card_id, grant_id = excluded.grant_id, digest = excluded.digest,"
                " state = excluded.state, body = excluded.body, updated = excluded.updated",
                (
                    key,
                    space_id,
                    action,
                    actor,
                    card_id,
                    grant_id,
                    digest,
                    state,
                    json.dumps(body or {}),
                    stamp,
                    stamp,
                ),
            )

    def end(self, key: str, state: OpState) -> bool:
        """Records how the operation ended; False when there is no such operation."""
        return bool(
            self._store.run(
                "UPDATE operations SET state = ?, updated = ? WHERE key = ?", (state, now_iso(), key)
            )
        )

    def get(self, key: str) -> Operation | None:
        rows = self._store.query("SELECT * FROM operations WHERE key = ?", (key,))
        return _row(rows[0]) if rows else None

    def unsettled(self) -> list[Operation]:
        """Every operation still authorized or dispatching, oldest first: what a closed app left."""
        rows = self._store.query(
            "SELECT * FROM operations WHERE state IN (?, ?) ORDER BY created, rowid", OPEN
        )
        return [_row(r) for r in rows]


def _row(r: Any) -> Operation:
    return Operation(
        key=r["key"],
        space_id=r["space_id"],
        action=r["action"],
        actor=r["actor"],
        card_id=r["card_id"],
        grant_id=r["grant_id"],
        digest=r["digest"],
        state=r["state"],
        body=json.loads(r["body"]),
        created=r["created"],
        updated=r["updated"],
    )

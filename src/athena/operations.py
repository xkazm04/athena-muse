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

**Checkers.** Some actions can tell, after the fact, whether a run of theirs happened: a twin's send by
its own operation, a record by its key, a forget by the row being gone, a fact a tainted turn asked
to keep by a memory carrying the card's id (ADR 0064), a usage setting by its value being the one in force
(ADR 0072), a connected app or the project one asked for by its own row. A checker answers `Checked`
(it happened, or it may have), or None when it did not happen. The gate asks it when a run broke, and
when the next start finds a run a closed app left open; an action with no checker may have happened.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Literal, cast

from athena import admission
from athena.clock import now_iso
from athena.contracts import Card, ReceiptOutcome, RecordKind
from athena.errors import ApiError
from athena.store import Store

if TYPE_CHECKING:
    from athena.app import Daemon

OpState = Literal["authorized", "dispatching", "confirmed", "refused", "uncertain"]
#: The states of an operation a closed app may have left running.
OPEN: tuple[OpState, ...] = ("authorized", "dispatching")
#: Why a run a closed app cut off went back to the person: it may have happened.
INTERRUPTED = "The app closed while this ran, so it may have happened. Check before you sign it again."
#: Why a run a closed app cut off before it did anything went back to the person as it was.
NOT_RUN = "The app closed before this ran, so nothing changed. Sign it again when you like."
#: What a receipt's outcome makes of an operation's end.
ENDS: dict[str, OpState] = {"ok": "confirmed", "failed": "refused", "unknown": "uncertain"}


@dataclass(frozen=True)
class Checked:
    """What a checker found of one signed run. `outcome`: `ok` (it happened) or `unknown` (it may
    have); `said`: the card's outcome, or why it may have happened; `key`: the operation inside the run
    it was found by (a twin send's key); `amend`: what the card keeps for its next signature."""

    outcome: ReceiptOutcome
    said: str
    key: str | None = None
    amend: dict[str, Any] | None = None


#: (the signed card, its run's operation) -> what happened, or None when it did not happen.
Checker = Callable[[Card, "Operation"], Checked | None]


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

    def end_open(self, key: str, state: OpState) -> bool:
        """Records how the operation ended when it is still open; False when it is not."""
        return bool(
            self._store.run(
                "UPDATE operations SET state = ?, updated = ? WHERE key = ? AND state IN (?, ?)",
                (state, now_iso(), key, *OPEN),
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


def checkers(daemon: Daemon) -> dict[str, Checker]:
    """The actions whose runs can be checked after the fact (ADR 0056)."""
    from athena.openwork import done as goal_done
    from athena.partner import handover
    from athena.records.kinds import NAMED_KEY
    from athena.standing import tools as standing_tools
    from athena.standing import trust as standing_trust
    from athena.twins import missions, propose  # the twins package runs its setup turn through the gate
    from athena.usage import tools as usage_tools

    def forgot(card: Card, _op: Operation) -> Checked | None:
        mem_id = str(card["args"].get("id", ""))
        store = daemon.store
        if store.query("SELECT 1 FROM memory WHERE id = ?", (mem_id,)):
            return None
        gone = store.query("SELECT 1 FROM memory_trash WHERE id = ?", (mem_id,)) or store.query(
            "SELECT 1 FROM memory_gone WHERE id = ?", (mem_id,)
        )
        return Checked("ok", "Forgotten.") if gone else None

    def kept(card: Card, _op: Operation) -> Checked | None:
        args = card["args"]
        kind = cast("RecordKind", args.get("kind"))
        body = dict(args.get("body") or {})
        if kind in NAMED_KEY and args.get("key"):  # as the executor keeps it
            body["key"] = args["key"]
        try:
            key, cleaned = daemon.records.prepare(card["space_id"], kind, body)
        except ApiError:
            return None
        latest = daemon.records.latest(card["space_id"], kind, key)
        if not latest or latest[0]["body"] != cleaned:
            return None
        return Checked("ok", f"Kept as revision {latest[0]['rev']} of {latest[0]['key']}.")

    def remembered(card: Card, _op: Operation) -> Checked | None:
        # ADR 0064: a fact a signed card kept carries the card's id, whether it is kept or in the trash
        return Checked("ok", "Kept.") if daemon.memory.by_card(card["id"]) else None

    def changed(card: Card, _op: Operation) -> Checked | None:
        said = usage_tools.signed(daemon, card)
        return Checked("ok", said) if said is not None else None

    def scheduled(card: Card, _op: Operation) -> Checked | None:
        said = standing_tools.signed(daemon, card)
        return Checked("ok", said) if said is not None else None

    def finished(card: Card, _op: Operation) -> Checked | None:
        said = goal_done.signed(daemon, card)
        return Checked("ok", said) if said is not None else None

    def handed(card: Card, _op: Operation) -> Checked | None:
        said = handover.signed(daemon, card)
        return Checked("ok", said) if said is not None else None

    def trusted(card: Card, _op: Operation) -> Checked | None:
        said = standing_trust.signed(daemon, card)
        return Checked("ok", said) if said is not None else None

    def readable(card: Card, _op: Operation) -> Checked | None:
        said = admission.signed(daemon, card)
        return Checked("ok", said) if said is not None else None

    def linked(card: Card, _op: Operation) -> Checked | None:
        said = daemon.links.signed(card)
        return Checked("ok", said) if said is not None else None

    def started(card: Card, _op: Operation) -> Checked | None:
        said = daemon.links.started(card)
        return Checked("ok", said) if said is not None else None

    def merged(card: Card, _op: Operation) -> Checked | None:
        said = daemon.runs.signed(card)
        if said is None and (unsure := daemon.runs.putting.unsure(card)) is not None:
            return Checked("unknown", unsure)
        return Checked("ok", said) if said is not None else None

    def twinned(card: Card, _op: Operation) -> Checked | None:
        said = propose.signed(daemon, card)
        return Checked("ok", said) if said is not None else None

    return {
        "link_grant": linked,
        "project_start": started,
        "run_merge": merged,
        "forget": forgot,
        "remember": remembered,
        "usage_set": changed,
        "schedule_fetch": scheduled,
        "goal_done": finished,
        "hand_over": handed,
        "site_trust": trusted,
        "source_read": readable,
        "record_put": kept,
        "twin_add": twinned,
        "twin_send": lambda card, op: missions.checked(daemon, card, op),
    }

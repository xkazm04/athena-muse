"""Action receipts (ADR 0041): one versioned row for every action run on the person's behalf, whoever ran it.

The audit was scattered: a card's history, the model-call ledger, a mission's turns, a routine's runs.
Automatic twin sends and an agent's unattended calls kept nothing at all. A receipt is the one record
of *responsibility*: who acted, what they did, where it went, and what came of it.

The rules:

- **A signed card writes exactly one receipt** when its run ends, whatever the action (actor
  `person`): `ok` with what the run said; `failed` with the problem when it raised (the gate put the
  card back to waiting); `unknown` when a door it went through sent and heard no answer.
- **An outbound write without a card writes its own receipt**: a twin's send or note (`twin`), an
  agent's unattended app call (`agent:<label>`), a routine's (`routine`), Athena's own (`athena`).
- **Reads never write one.** Neither does local bookkeeping (memory, an agent's note, a file brought
  in) unless a card was signed for it.
- **No bodies.** A receipt names its target (a recipient, a page, a host, an app's tool) and a short
  summary, never a message's text.
- **One idempotency key each**: the caller's (`params["idempotency_key"]` into a connector), else the
  card's id for a card's run, else minted.
- **`version`** is the record's shape (`RECEIPT_VERSION`); a new shape is a new number and every older
  row stays readable.

Who is acting travels with the call as a context (`ACTING`), set at the choke points: the gate around
an executor, the MCP server around an agent's unattended call, the twins' and routines' hosts around
their runs. A door (the connector service, an app call) reports into it and never needs to know who
asked. A write that finds no context still writes its receipt, under the door's own actor and core.
"""

from __future__ import annotations

import logging
import sqlite3
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass

from athena.clock import mint, now_iso
from athena.contracts import RECEIPT_VERSION, AppEvent, Receipt, ReceiptOutcome, ReceiptPage
from athena.errors import ApiError
from athena.store import Store

log = logging.getLogger(__name__)

#: A target and a summary are short lines, never a body.
TARGET_MAX = 200
SUMMARY_MAX = 160
REASON_MAX = 300
#: How bad an outcome is when two doors of one action disagree: what may have happened outranks what
#: surely failed, which outranks what went.
_RANK: dict[ReceiptOutcome, int] = {"ok": 0, "failed": 1, "unknown": 2}
#: The reason kept when a run broke without saying why in plain words.
BROKE = "It could not be done, so nothing changed."


def cut(text: str, limit: int) -> str:
    """One line of at most `limit` characters, an ellipsis where it was cut."""
    one = " ".join(str(text).split())
    return one if len(one) <= limit else one[: limit - 1] + "…"


@dataclass
class Acting:
    """Who is acting, for which project. With `action` set it is one action: the doors inside it note
    what they did here, and exactly one receipt is written when it ends."""

    receipts: Receipts
    actor: str
    space_id: str
    action: str | None = None
    summary: str = ""
    target: str = ""
    card_id: str | None = None
    lease_id: str | None = None
    key: str | None = None
    outcome: ReceiptOutcome = "ok"
    reason: str = ""
    said: str = ""  # what the run answered when it went (a card's outcome)

    def note(
        self, *, target: str = "", outcome: ReceiptOutcome = "ok", reason: str = "", key: str | None = None
    ) -> None:
        """A door inside this action reports what it did. The first target named stands; the worst
        outcome wins, with its reason; a caller's idempotency key replaces the default one."""
        if target and not self.target:
            self.target = target
        if key:
            self.key = key
        if _RANK[outcome] > _RANK[self.outcome]:
            self.outcome, self.reason = outcome, reason


#: The context of the call running now; None outside every choke point.
ACTING: ContextVar[Acting | None] = ContextVar("athena_acting", default=None)


def note(
    *, target: str = "", outcome: ReceiptOutcome = "ok", reason: str = "", key: str | None = None
) -> None:
    """A door reports into the action running now; outside one action it writes nothing (an app read,
    a turn's own call). The connector service writes its own receipt instead (`Receipts.outbound`)."""
    acting = ACTING.get()
    if acting is not None and acting.action is not None:
        acting.note(target=target, outcome=outcome, reason=reason, key=key)


def outbound(
    fallback: Receipts | None,
    *,
    actor: str,
    action: str,
    target: str,
    summary: str,
    outcome: ReceiptOutcome,
    reason: str = "",
    key: str | None = None,
) -> None:
    """A door's outbound write, kept by whoever is acting now, else by the door's own `fallback`. With
    neither (a door built outside the daemon) there is nowhere to keep it, which is logged."""
    acting = ACTING.get()
    writer = acting.receipts if acting is not None else fallback
    if writer is None:
        log.warning("an outbound %s ran with nowhere to keep its receipt", action)
        return
    writer.outbound(
        actor=actor, action=action, target=target, summary=summary, outcome=outcome, reason=reason, key=key
    )


def scoped[T](acting: Acting | None, items: Iterator[T]) -> Iterator[T]:
    """`items` with `acting` in place around every step: a streamed run (a rehearsal) whose steps are
    pulled from different threads keeps one actor."""
    while True:
        token = ACTING.set(acting)
        try:
            item = next(items)
        except StopIteration:
            return
        finally:
            ACTING.reset(token)
        yield item


def _row(r: sqlite3.Row) -> Receipt:
    out: Receipt = {
        "id": r["id"],
        "version": int(r["version"]),
        "space_id": r["space_id"],
        "at": r["at"],
        "actor": r["actor"],
        "action": r["action"],
        "target": r["target"],
        "summary": r["summary"],
        "key": r["idem_key"],
        "outcome": r["outcome"],
    }
    if r["reason"]:
        out["reason"] = r["reason"]
    if r["card_id"]:
        out["card_id"] = r["card_id"]
    if r["lease_id"]:
        out["lease_id"] = r["lease_id"]
    return out


class Receipts:
    """The receipts table: written at the choke points, read newest first as one audit."""

    def __init__(self, store: Store, publish: Callable[[AppEvent], None] | None = None) -> None:
        self._store = store
        self._publish = publish  # ADR 0084: `receipt_filed` for each receipt `write` kept

    # --- writing --------------------------------------------------------------------------------

    def make(
        self,
        *,
        space_id: str,
        actor: str,
        action: str,
        target: str,
        summary: str,
        outcome: ReceiptOutcome,
        reason: str = "",
        card_id: str | None = None,
        lease_id: str | None = None,
        key: str | None = None,
    ) -> Receipt:
        """One receipt, cut to its short lines, not kept yet."""
        out: Receipt = {
            "id": mint("rcp_"),
            "version": RECEIPT_VERSION,
            "space_id": space_id,
            "at": now_iso(),
            "actor": cut(actor, 60),
            "action": cut(action, 80),
            "target": cut(target, TARGET_MAX),
            "summary": cut(summary, SUMMARY_MAX),
            "key": key or mint("idem_"),
            "outcome": outcome,
        }
        if reason:
            out["reason"] = cut(reason, REASON_MAX)
        if card_id:
            out["card_id"] = card_id
        if lease_id:
            out["lease_id"] = lease_id
        return out

    def insert(self, receipt: Receipt) -> None:
        """Keeps one receipt, or raises. Inside a caller's transaction it commits with the change it
        records, or neither does (ADR 0056: a card's end and its receipt)."""
        self._store.run(
            "INSERT INTO receipts(id, space_id, at, version, actor, action, target, summary, idem_key,"
            " outcome, reason, card_id, lease_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                receipt["id"],
                receipt["space_id"],
                receipt["at"],
                receipt["version"],
                receipt["actor"],
                receipt["action"],
                receipt["target"],
                receipt["summary"],
                receipt["key"],
                receipt["outcome"],
                receipt.get("reason"),
                receipt.get("card_id"),
                receipt.get("lease_id"),
            ),
        )

    def write(
        self,
        *,
        space_id: str,
        actor: str,
        action: str,
        target: str,
        summary: str,
        outcome: ReceiptOutcome,
        reason: str = "",
        card_id: str | None = None,
        lease_id: str | None = None,
        key: str | None = None,
    ) -> Receipt:
        """One receipt, cut to its short lines. A write that fails is logged, never raised: the action
        it records already happened, and losing the receipt must not make it look as if it had not."""
        out = self.make(
            space_id=space_id,
            actor=actor,
            action=action,
            target=target,
            summary=summary,
            outcome=outcome,
            reason=reason,
            card_id=card_id,
            lease_id=lease_id,
            key=key,
        )
        try:
            self.insert(out)
        except sqlite3.Error as e:
            log.warning("a receipt for %s was not kept (%s)", action, type(e).__name__)
            return out
        if self._publish is not None:
            self._publish({"type": "receipt_filed", "space_id": out["space_id"], "receipt": out})
        return out

    @contextmanager
    def acting(self, actor: str, space_id: str, *, lease_id: str | None = None) -> Iterator[Acting]:
        """Who acts inside this block, for which project. It writes nothing itself; each outbound
        write inside writes its own receipt under this actor (a twin's mission run, a routine's)."""
        acting = Acting(receipts=self, actor=actor, space_id=space_id, lease_id=lease_id)
        token = ACTING.set(acting)
        try:
            yield acting
        finally:
            ACTING.reset(token)

    @contextmanager
    def collect(
        self,
        actor: str,
        space_id: str,
        action: str,
        *,
        summary: str,
        target: str = "",
        card_id: str | None = None,
        lease_id: str | None = None,
        key: str | None = None,
    ) -> Iterator[Acting]:
        """One action whose receipt the caller keeps (`of`), in the transaction that records how it
        ended (ADR 0056). The doors inside note into it. It raised: `failed` with the problem in plain
        words, or `unknown` when a door noted that it may have gone; the raise goes on to the caller."""
        acting = Acting(
            receipts=self,
            actor=actor,
            space_id=space_id,
            action=action,
            summary=summary,
            target=target,
            card_id=card_id,
            lease_id=lease_id,
            key=key,
        )
        token = ACTING.set(acting)
        try:
            yield acting
        except BaseException as e:
            if acting.outcome != "unknown":
                acting.outcome = "failed"
            acting.reason = e.reason if isinstance(e, ApiError) else (acting.reason or BROKE)
            raise
        finally:
            ACTING.reset(token)

    def of(self, acting: Acting) -> Receipt:
        """The receipt of one collected action as it stands now, not kept yet."""
        return self.make(
            space_id=acting.space_id,
            actor=acting.actor,
            action=acting.action or "",
            target=acting.target,
            summary=acting.summary,
            outcome=acting.outcome,
            reason=acting.reason if acting.outcome != "ok" else (acting.reason or acting.said),
            card_id=acting.card_id,
            lease_id=acting.lease_id,
            key=acting.key,
        )

    @contextmanager
    def action(
        self,
        actor: str,
        space_id: str,
        action: str,
        *,
        summary: str,
        target: str = "",
        card_id: str | None = None,
        lease_id: str | None = None,
        key: str | None = None,
    ) -> Iterator[Acting]:
        """One action: exactly one receipt when the block ends. It went (`ok`, or what a door inside
        noted) unless it raised: then `failed` with the problem in plain words, or `unknown` when a
        door noted that it may have gone. The raise goes on to the caller."""
        collected: Acting | None = None
        try:
            with self.collect(
                actor,
                space_id,
                action,
                summary=summary,
                target=target,
                card_id=card_id,
                lease_id=lease_id,
                key=key,
            ) as acting:
                collected = acting
                yield acting
        finally:
            if collected is not None:
                try:
                    self.insert(self.of(collected))
                except sqlite3.Error as e:
                    log.warning("a receipt for %s was not kept (%s)", action, type(e).__name__)

    def outbound(
        self,
        *,
        actor: str,
        action: str,
        target: str,
        summary: str,
        outcome: ReceiptOutcome,
        reason: str = "",
        key: str | None = None,
    ) -> None:
        """A write through a connected account (the connector service's door). Inside one action it
        notes into it; otherwise it writes its own receipt under whoever is acting, or under `actor`
        (the door's own) in core when nobody said."""
        acting = ACTING.get()
        if acting is not None and acting.action is not None:
            acting.note(target=target, outcome=outcome, reason=reason, key=key)
            return
        writer = acting.receipts if acting is not None else self
        writer.write(
            space_id=acting.space_id if acting is not None else "",
            actor=acting.actor if acting is not None else actor,
            action=action,
            target=target,
            summary=summary,
            outcome=outcome,
            reason=reason if outcome != "ok" else "",
            lease_id=acting.lease_id if acting is not None else None,
            key=key,
        )

    # --- reading --------------------------------------------------------------------------------

    def page(self, space_id: str | None, limit: int, before: str | None = None) -> ReceiptPage:
        """Newest first, `limit` at most; one project's when `space_id` is given, else every
        project's. `before` is the `next` of the page before (a receipt id); an unknown one is
        refused rather than read as the start."""
        where: list[str] = []
        params: list[object] = []
        if space_id is not None:
            where.append("space_id = ?")
            params.append(space_id)
        if before is not None:
            found = self._store.query("SELECT rowid FROM receipts WHERE id = ?", (before,))
            if not found:
                raise ApiError("bad_request", "that page of receipts is gone; start again from the newest")
            where.append("rowid < ?")
            params.append(found[0][0])
        clause = f" WHERE {' AND '.join(where)}" if where else ""
        rows = self._store.query(
            f"SELECT * FROM receipts{clause} ORDER BY rowid DESC LIMIT ?", (*params, limit + 1)
        )
        out: ReceiptPage = {"receipts": [_row(r) for r in rows[:limit]]}
        if len(rows) > limit:
            out["next"] = out["receipts"][-1]["id"]
        return out

    def unknown(self, space_id: str | None = None) -> list[Receipt]:
        """One project's receipts whose outcome is `unknown`, or every project's, oldest first: what may
        have happened. The `+` keeps to their own small index: in the order of `receipts_at` SQLite would
        walk every receipt there is."""
        one, params = (" AND space_id = ?", (space_id,)) if space_id is not None else ("", ())
        rows = self._store.query(
            f"SELECT * FROM receipts WHERE outcome = 'unknown'{one} ORDER BY +at, rowid", params
        )
        return [_row(r) for r in rows]

    def went(self, space_id: str | None = None) -> set[str]:
        """The keys of those receipts that an `ok` with the same key came after (ADR 0061): it went. A
        `failed` one settles nothing before it. One read, however many keys."""
        one, params = (" AND space_id = ?", (space_id,)) if space_id is not None else ("", ())
        rows = self._store.query(
            "SELECT idem_key FROM receipts WHERE idem_key IN"
            f" (SELECT idem_key FROM receipts WHERE outcome = 'unknown'{one}) GROUP BY idem_key"
            " HAVING MAX(CASE WHEN outcome = 'ok' THEN rowid END)"
            " > MAX(CASE WHEN outcome = 'unknown' THEN rowid END)",
            params,
        )
        return {r["idem_key"] for r in rows}

    def by_key(self, key: str) -> list[Receipt]:
        """Every receipt with this idempotency key, oldest first: whether an action already went, or
        may have (`unknown`), before it is tried again."""
        rows = self._store.query("SELECT * FROM receipts WHERE idem_key = ? ORDER BY rowid", (key,))
        return [_row(r) for r in rows]

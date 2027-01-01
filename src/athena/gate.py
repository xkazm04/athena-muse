"""The gate: GATED actions file a card; a card resolves exactly once.

A twin's draft (ADR 0009) is a card whose text the person may edit before signing: the edited copy
is stored on the card, the original kept beside it as `drafted`. An executor that fails returns the
card to `waiting` and its problem is the answer, so a card never reads as signed when nothing ran
and the person can sign it again once the problem is fixed.

Every run of a signed card writes exactly one action receipt (ADR 0041), actor `person`: what it did,
where it went, and whether it went, failed, or may have gone.

A signed run is one operation (ADR 0056), recorded in the same transaction as the signature; its end,
its receipt and the card's end commit in one transaction after the executor returns. Nothing is held
open while the executor runs, and an app that closed in between leaves the operation open for the next
start to settle.

Two more ends (ADR 0035). An executor that finds the world moved on since the card was filed (the
other side wrote again under a twin's draft) raises `SetAside`: the card ends `superseded` with that
sentence as its outcome, and nothing ran. A second signature of a card already signed and run is the
same request again: it answers the recorded card and runs nothing, while a signature that arrives
while the first one is still running loses the race ("already decided").

A finished piece may be put in by Athena on the person's standing word (ADR 0213): the same resolution,
with `word`, the time that word was given. Its card keeps it (`by_word`), its receipt's actor is `athena`, and
the person's own answer to the card comes before hers: she stops trying and it is decided by them.
"""

from __future__ import annotations

import builtins
import json
import logging
import sqlite3
import threading
from collections.abc import Callable, Mapping
from contextlib import suppress
from contextvars import ContextVar
from typing import Any, Literal, Protocol

from athena import taint
from athena.clock import mint, now_iso
from athena.codes import Said, phrase
from athena.contracts import TEXT_MAX, ActionName, Card, CardState, Verdict
from athena.errors import ApiError
from athena.events import Events
from athena.operations import (
    ENDS,
    INTERRUPTED,
    NOT_RUN,
    OPEN,
    Checked,
    Checker,
    Operation,
    Operations,
    digest,
)
from athena.receipts import ACTING, BROKE, Acting, Receipts
from athena.store import Store, readable

log = logging.getLogger(__name__)

# Runs an approved action and returns a plain-words outcome. Registered by the turn package (WP3).
# It raises (ApiError, in plain words) when the action did not happen.
Executor = Callable[[Card], str]

#: The actions whose text the person may edit when signing, and how long that text may be: one
#: Gmail message, one Notion note (as the practice page's lines are cut).
EDITABLE: dict[str, int] = {"twin_send": TEXT_MAX, "twin_note": 4000, "twin_send_web": TEXT_MAX}

#: The outside agent a call is running for (spark agent-leases), set by the MCP server around one
#: agent's call: every card filed meanwhile starts `<label> asks:`, so the person sees who asked.
ASKER: ContextVar[str | None] = ContextVar("athena_asker", default=None)


class Filing(Protocol):
    """Who answers for the cards filed while a connected app's call runs (`athena.links.asked`)."""

    def admit(self) -> None:
        """Raises ApiError, in plain words, when no more cards may be filed for it."""

    def filed(self, card_id: str, space_id: str) -> None:
        """A card was filed for it; called in the card's own transaction."""


#: The connected app a call is running for: every card filed meanwhile is counted against its limits and
#: kept as one it caused, whichever door files it.
FILING: ContextVar[Filing | None] = ContextVar("athena_filing", default=None)


class SetAside(Exception):
    """Raised by an executor that must not run because what the card was signed for no longer holds.
    `outcome` is the plain-words reason; the card ends `superseded` and nothing ran."""

    def __init__(self, outcome: str) -> None:
        super().__init__(outcome)
        self.outcome = outcome


#: How a signed run leaves its card: approved, set aside, or waiting on the person again.
End = Literal["approved", "superseded", "waiting"]

#: How long the person's answer waits for her to leave a card she is putting in on their standing word: what
#: is on its way to another computer is let arrive first.
GIVE_WAY_S = 180.0

#: The states a card's signature cannot change any more.
FINAL: frozenset[CardState] = frozenset({"approved", "declined", "superseded"})


def _card(r: sqlite3.Row) -> Card:
    c: Card = {
        "id": r["id"],
        "space_id": r["space_id"],
        "action": r["action"],
        "label": r["label"],
        "args": json.loads(r["args"]),
        "state": r["state"],
        "created": r["created"],
    }
    if r["resolved"] is not None:
        c["resolved"] = r["resolved"]
    if r["outcome"] is not None:
        c["outcome"] = r["outcome"]
    if r["label_code"] is not None:
        c["label_code"] = json.loads(r["label_code"])
    return c


def _label(label: Said | str) -> tuple[str, str | None]:
    """A card's label as stored: its English, and its phrase as JSON when it has one."""
    if isinstance(label, Said):
        return label.text, json.dumps(label.code)
    return label, None


#: The card's own arguments that name where a signed action goes, in the order a receipt looks for one
#: (a door it runs through may name it more exactly: an app's tool, a connector's recipient).
TARGET_ARGS = ("to", "where", "origin", "url", "address", "page", "label")


def target_of(card: Card) -> str:
    """Where a signed card's action goes, from its own arguments: a recipient, a page, a host. Never
    its text."""
    args = card["args"]
    for name in TARGET_ARGS:
        value = args.get(name)
        if isinstance(value, list):
            value = ", ".join(str(v) for v in value)
        if isinstance(value, str) and value.strip():
            return value.strip()
    if card["action"] == "record_put":
        return f"{args.get('kind', 'record')} record"
    return ""


class Gate:
    def __init__(self, store: Store, events: Events, receipts: Receipts | None = None) -> None:
        self._store = store
        self._events = events
        self._executor: Executor | None = None
        self.receipts = receipts if receipts is not None else Receipts(store)
        self.operations = Operations(store)  # every signed run, recorded before it runs (ADR 0056)
        self._checkers: dict[str, Checker] = {}  # set by `start`: whether a run happened, per action
        self._running: dict[str, bool] = {}  # cards being decided now, and whether by her on a standing word
        self._asked: list[str] = []  # those the person answers while she is at them
        self._guard = threading.Condition()
        #: Tells her to leave a card: set by `athena.runs.puts_in`.
        self.give_way: Callable[[str], None] = lambda card_id: None

    def set_executor(self, executor: Executor) -> None:
        self._executor = executor

    def file(self, space_id: str, action: ActionName, args: dict[str, Any], label: Said | str) -> Card:
        """Publishes `card_filed`. Inside an outside agent's call the label says who asks; inside a
        connected app's the card is also counted against its limits, and refused past them. A label
        with a code keeps it beside its English (`label_code`), for the window to word."""
        asker, filing = ASKER.get(), FILING.get()
        if asker:
            # the card's own English: an app's action names its tool there, which its phrase does not
            label = (
                Said(f"{asker} asks: {label.text}", phrase("cards.asks", asker=asker, label=label.code))
                if isinstance(label, Said)
                else f"{asker} asks: {label}"
            )
        text, code = _label(label)
        clean = int(asker is None and filing is None and taint.clean())
        card_id = mint("card_")
        with self._store.tx():
            if filing is not None:
                filing.admit()
            self._store.run(
                "INSERT INTO cards(id, space_id, action, label, args, state, created, label_code, clean) "
                "VALUES (?,?,?,?,?,'waiting',?,?,?)",
                (card_id, space_id, action, text, json.dumps(args), now_iso(), code, clean),
            )
            if filing is not None:
                filing.filed(card_id, space_id)
        card = self.get(card_id)
        self._events.publish({"type": "card_filed", "card": card})
        return card

    def withdraw(self, card_id: str, why: str, *, declined: bool = False, word: str | None = None) -> bool:
        """Ends a waiting card nothing needs any more, with why. Nothing runs. `superseded`, or
        `declined` for a card whose owner keeps what it made only on a no (a run's merge, a person
        waiting to join); with `word` that no is hers, on the person's standing word. False when it was
        not waiting: one being signed now is left to its run."""
        by, given = ("", ()) if word is None else (", args = json_set(args, '$.by_word', ?)", (word,))
        changed = self._store.run(
            f"UPDATE cards SET state = ?, resolved = ?, outcome = ?{by} WHERE id = ? AND state = 'waiting'",
            ("declined" if declined else "superseded", now_iso(), why, *given, card_id),
        )
        if changed:
            self._events.publish({"type": "card_resolved", "card": self.get(card_id)})
        return bool(changed)

    def resolve(
        self, card_id: str, verdict: Verdict, edited: str | None = None, *, word: str | None = None
    ) -> Card:
        """One conditional UPDATE (`WHERE state = 'waiting'`), committed with the operation it authorizes
        (ADR 0056). Approve runs the executor once, after the UPDATE won. A signature that arrives
        while another is being decided loses the race: ApiError("bad_request", "already decided").
        Once it is decided, approving it again is the same
        request again: it answers the recorded card (its outcome included) and runs nothing, unless
        it carries other words than the ones signed, or the card was declined: "already decided".
        An executor that raises returns the card to `waiting` and raises its problem in plain words;
        one that raises `SetAside` ends it `superseded` with that outcome. `edited` is the person's
        text for a twin's draft: checked for the action, then stored on the card in place of the
        draft's (which stays as `drafted`). A run writes one receipt (ADR 0041), ok or not (a card set
        aside is a run that sent nothing: `failed`, with the reason); a decline runs nothing and writes
        none. Publishes `card_resolved` when the card changed, also when its run raised. `word`: Athena puts
        it in on the person's standing word, given at that time; whoever else asks is the person."""
        self.get(card_id)  # unknown_ref when absent
        self._take(card_id, hers=word is not None)
        try:
            return self._resolve(self.get(card_id), verdict, edited, word)
        finally:
            self._leave(card_id)

    def _take(self, card_id: str, *, hers: bool) -> None:
        """Takes a card to be decided. The person's answer waits until she has left it, and she does not
        take one the person is waiting for."""
        with self._guard:
            if not hers and self._running.get(card_id):
                self._asked.append(card_id)
                try:
                    self.give_way(card_id)
                    self._guard.wait_for(lambda: card_id not in self._running, GIVE_WAY_S)
                finally:
                    self._asked.remove(card_id)
            if card_id in self._running or (hers and card_id in self._asked):
                raise ApiError("bad_request", "already decided")
            self._running[card_id] = hers

    def _leave(self, card_id: str) -> None:
        with self._guard:
            self._running.pop(card_id, None)
            self._guard.notify_all()

    def _resolve(self, before: Card, verdict: Verdict, edited: str | None, word: str | None) -> Card:
        card_id = before["id"]
        if before["state"] in FINAL:
            return self._again(before, verdict, edited)
        args = _edit(before, edited) if edited is not None and verdict == "approve" else before["args"]
        args = {k: v for k, v in args.items() if k != "by_word"}
        if word is not None:
            args["by_word"] = word
        runs = verdict == "approve" and self._executor is not None
        with self._store.tx() as db:  # the signature and the run it authorizes commit together (ADR 0056)
            changed = db.execute(
                "UPDATE cards SET state = ?, resolved = ?, args = ? WHERE id = ? AND state = 'waiting'",
                ("approved" if verdict == "approve" else "declined", now_iso(), json.dumps(args), card_id),
            ).rowcount
            if changed and runs:
                self.operations.begin(
                    card_id,
                    space_id=before["space_id"],
                    action=before["action"],
                    actor=_actor(args),
                    card_id=card_id,
                    digest=digest(args),
                    body={"attempt": mint("run_")},  # this run, told apart from any earlier one
                    again=True,  # a signature is the person's decision, also after an uncertain run
                    state="authorized",
                )
        card = self.get(card_id)
        if changed == 0:
            return self._again(card, verdict, edited)
        try:
            if runs:
                card = self._run(card)
        except BaseException:  # the windows read how the card stands now, and why it failed is kept
            with suppress(Exception):
                self._events.publish({"type": "card_resolved", "card": self.get(card_id)})
            raise
        self._events.publish({"type": "card_resolved", "card": card})
        return card

    def _run(self, card: Card) -> Card:
        """Runs a signed card once, then ends it: its receipt, its operation's end and the card's end
        commit in one transaction (ADR 0056). Nothing is held open while the executor runs. A run that
        broke is asked of its action's checker first: what is known to have happened ends approved, what
        may have happened goes back to the person with what its next signature needs. A run cut off
        (a BaseException: the app stopping) ends the same way, as far as it still can, and the
        exception goes on."""
        executor = self._executor
        assert executor is not None
        problem: Exception | None = None
        cut_off: BaseException | None = None
        end: End = "approved"
        with self.receipts.collect(
            _actor(card["args"]),
            card["space_id"],
            card["action"],
            summary=card["label"],
            target=target_of(card),
            card_id=card["id"],
            key=card["id"],
        ) as acting:
            try:
                outcome = executor(card)
            except SetAside as aside:
                end = "superseded"
                if acting.outcome != "unknown":
                    acting.outcome, acting.reason = "failed", aside.outcome
                acting.said = aside.outcome
            except Exception as e:
                end, problem = "waiting", e
                if acting.outcome != "unknown":
                    acting.outcome = "failed"
                acting.reason = e.reason if isinstance(e, ApiError) else f"{BROKE} Try again."
            except BaseException as e:
                cut_off = e
            else:
                acting.said = outcome if isinstance(outcome, str) else ""
        if cut_off is not None:
            try:
                self._settle(card["id"], acting, self._found(card), cut_off=True)
            except BaseException as e:  # the app is going: the next start settles it
                log.warning(
                    "a cut-off %s card was left for the next start (%s)", card["action"], type(e).__name__
                )
            raise cut_off
        if problem is None:
            return self._close(card["id"], acting, end)
        checked = self._check(card)
        if checked is None:
            card = self._close(card["id"], acting, end)
        else:
            card = self._settle(card["id"], acting, checked)
            if card["state"] == "approved":  # it happened after all: the run broke after the fact
                return card
        if isinstance(problem, ApiError):
            raise problem
        log.warning("a signed %s card did not run (%s)", card["action"], type(problem).__name__)
        raise ApiError("bad_request", checked.said if checked is not None else acting.reason) from None

    def _check(self, card: Card) -> Checked | None:
        """What the action's checker finds of this card's run; None when it has none or found nothing
        happened."""
        checker = self._checkers.get(card["action"])
        op = self.operations.get(card["id"])
        return checker(card, op) if checker is not None and op is not None else None

    def _found(self, card: Card) -> Checked | None:
        """What is known of a run that was cut off: its checker's answer (None: it did not happen), or
        that it may have happened when its action has no checker."""
        checker = self._checkers.get(card["action"])
        op = self.operations.get(card["id"])
        if checker is None or op is None:
            return Checked("unknown", INTERRUPTED)
        return checker(card, op)

    def _settle(
        self, card_id: str, acting: Acting, checked: Checked | None, *, cut_off: bool = False
    ) -> Card:
        """Ends a run by what was found of it: approved when it happened, waiting when it may have (with
        what its next signature needs, marked interrupted when it was cut off) or when it did not
        (`checked` None: as it was before the signature)."""
        if checked is None:
            acting.outcome, acting.reason, acting.said = "failed", NOT_RUN, ""
            return self._close(card_id, acting, "waiting")
        acting.outcome, acting.said = checked.outcome, checked.said
        acting.reason = checked.said if checked.outcome != "ok" else ""
        if checked.key:
            acting.key = checked.key
        amend = dict(checked.amend or {})
        if checked.outcome != "ok" and cut_off:
            amend["interrupted"] = {"at": now_iso(), "why": checked.said}
        end: End = "approved" if checked.outcome == "ok" else "waiting"
        return self._close(card_id, acting, end, amend, inner=checked.key)

    def _close(
        self,
        card_id: str,
        acting: Acting,
        end: End,
        amend: dict[str, Any] | None = None,
        inner: str | None = None,
    ) -> Card:
        """One run's end in one transaction: its receipt, its operation's end (by the receipt's outcome)
        and the card's: approved with what the run said, set aside with why, or waiting again (with
        `amend` merged into its args) when it did not go or may have gone. `inner`: the operation
        inside the run (a twin send's) when it is still open: it ends the same way."""
        receipt = self.receipts.of(acting)
        said = acting.said[:1000]
        state = ENDS[acting.outcome]
        with self._store.tx():
            self.receipts.insert(receipt)
            self.operations.end(card_id, state)
            if inner and inner != card_id:
                self.operations.end_open(inner, state)
            if end == "waiting":
                args = {**self.get(card_id)["args"], **(amend or {})}
                args.pop("by_word", None)  # nothing was put in by it
                self._store.run(
                    "UPDATE cards SET state = 'waiting', resolved = NULL, args = ? WHERE id = ?",
                    (json.dumps(args), card_id),
                )
            elif end == "superseded":
                self._store.run(
                    "UPDATE cards SET state = 'superseded', outcome = ? WHERE id = ?", (said, card_id)
                )
            elif said:
                self._store.run("UPDATE cards SET outcome = ? WHERE id = ?", (said, card_id))
        return self.get(card_id)

    def start(self, checkers: Mapping[str, Checker]) -> int:
        """Keeps the actions' checkers and settles every operation a closed app left open (ADR 0056);
        answers how many. A signed run is settled by its checker: approved with its receipt when it
        happened, back to the person when it may have (marked interrupted) or did not. An operation of
        its own (a twin's send) ends `uncertain` with an `unknown` receipt, and its owner (the mission)
        looks for it before anything else. Nothing is run again. One that fails is logged and the
        others go on."""
        self._checkers = dict(checkers)
        found = self.operations.unsettled()
        settled = 0
        for op in sorted(found, key=lambda o: o.key != o.card_id):  # the cards' runs first
            current = self.operations.get(op.key)
            if current is None or current.state not in OPEN:
                continue  # settled with its card's run
            try:
                if current.card_id is not None and current.key == current.card_id:
                    self._recover(current)
                else:
                    self._orphan(current)
                settled += 1
            except Exception as e:
                log.warning("an operation left open was not settled (%s)", type(e).__name__)
        return settled

    def _recover(self, op: Operation) -> None:
        """A signed run a closed app left open."""
        try:
            card = self.get(op.key)
        except ApiError:
            self.operations.end(op.key, "uncertain")
            return
        if card["state"] != "approved":  # its end committed some other way
            self.operations.end(op.key, "uncertain")
            return
        acting = Acting(
            receipts=self.receipts,
            actor=op.actor,
            space_id=card["space_id"],
            action=card["action"],
            summary=card["label"],
            target=target_of(card),
            card_id=card["id"],
            key=card["id"],
        )
        self._settle(card["id"], acting, self._found(card), cut_off=True)
        self._events.publish({"type": "card_resolved", "card": self.get(card["id"])})

    def _orphan(self, op: Operation) -> None:
        """An operation of its own a closed app left open (a twin's send): it may have gone. It ends
        `uncertain` with an `unknown` receipt; a card still waiting on it keeps what its next signature
        needs to look for it first."""
        body = op.body
        receipt = self.receipts.make(
            space_id=op.space_id,
            actor=op.actor,
            action=str(body.get("receipt_action") or op.action),
            target=str(body.get("target", "")),
            summary=str(body.get("summary", "")),
            outcome="unknown",
            reason=str(body.get("interrupted") or INTERRUPTED),
            card_id=op.card_id,
            key=op.key,
        )
        with self._store.tx():
            self.receipts.insert(receipt)
            self.operations.end(op.key, "uncertain")
            pending = body.get("pending")
            if op.card_id and isinstance(pending, dict):
                card = self.get(op.card_id)
                if card["state"] == "waiting" and "pending" not in card["args"]:
                    self.amend(op.card_id, {"pending": pending})

    @staticmethod
    def _again(card: Card, verdict: Verdict, edited: str | None) -> Card:
        """A decided card asked again: the same approval answers what was recorded; anything else
        (a decline, a signature of a declined card, other words than the ones signed) is refused."""
        if verdict != "approve" or card["state"] == "declined":
            raise ApiError("bad_request", "already decided")
        if edited is not None and edited.strip() != str(card["args"].get("text", "")).strip():
            raise ApiError("bad_request", "already decided")
        return card

    def settle(self, card_id: str, outcome: str, *, key: str | None = None, word: str | None = None) -> bool:
        """Ends a waiting card approved with `outcome`, running nothing: what it was signed for is known
        to have happened already (ADR 0051: a signed send that went unconfirmed, found in Sent mail when
        the daemon woke). False when the card is not waiting or a signature of it is being decided now.
        The card's end, a resolution receipt (`ok`, with the action's `key`, so the `unknown` one it
        settles leaves the pending list) and its operation's end commit together (ADR 0056); joined to
        the caller's transaction when there is one. Publishes `card_resolved`. `word`: as in `resolve`."""
        with self._guard:
            if card_id in self._running:
                return False
            self._running[card_id] = False
        try:
            with self._store.tx():
                changed = self._store.run(
                    "UPDATE cards SET state = 'approved', resolved = ?, outcome = ? "
                    "WHERE id = ? AND state = 'waiting'",
                    (now_iso(), outcome[:1000], card_id),
                )
                if changed:
                    if word is not None:
                        self.amend(card_id, {"by_word": word})
                    card = self.get(card_id)
                    resolved = self.receipts.make(
                        space_id=card["space_id"],
                        actor=_actor(card["args"]),
                        action=card["action"],
                        target=target_of(card),
                        summary=card["label"],
                        outcome="ok",
                        reason=outcome,
                        card_id=card_id,
                        key=key or card_id,
                    )
                    self.receipts.insert(resolved)
                    self.operations.end(card_id, "confirmed")
        finally:
            self._leave(card_id)
        if changed:
            self._events.publish({"type": "card_resolved", "card": self.get(card_id)})
        return bool(changed)

    def amend(self, card_id: str, changes: dict[str, Any], *, label: Said | str | None = None) -> None:
        """Merges `changes` into a card's args: what an executor learned that the next signature needs
        (a twin's send whose outcome is unknown keeps its pending key here). A new `label` says what
        the next signature now does (a send not found asks whether to send it again)."""
        with self._store.tx():
            card = self.get(card_id)
            args = {**card["args"], **changes}
            if label is None:
                self._store.run("UPDATE cards SET args = ? WHERE id = ?", (json.dumps(args), card_id))
                return
            text, code = _label(label)
            self._store.run(
                "UPDATE cards SET args = ?, label = ?, label_code = ? WHERE id = ?",
                (json.dumps(args), text, code, card_id),
            )

    def maybe(self, card_id: str, why: Said) -> ApiError:
        """The problem to raise for a signed run that may have happened: the card keeps that (`interrupted`),
        so every window and her next turn say it before it is signed again."""
        self.amend(card_id, {"interrupted": {"at": now_iso(), "why": why.text}})
        return ApiError("bad_request", why)

    def reword(self, card_id: str, args: dict[str, Any], label: Said) -> None:
        """Puts `args` and `label` in place of what a card held and said, and of its receipts' summaries:
        where its words must go (a signed forget, ADR NEXT-O). Inside the run, its receipt too."""
        with self._store.tx():
            self._store.run(
                "UPDATE cards SET args = ?, label = ?, label_code = ? WHERE id = ?",
                (json.dumps(args), label.text, json.dumps(label.code), card_id),
            )
            self._store.run("UPDATE receipts SET summary = ? WHERE card_id = ?", (label.text, card_id))
        acting = ACTING.get()
        if acting is not None and acting.card_id == card_id:
            acting.summary = label.text

    def get(self, card_id: str) -> Card:
        rows = self._store.query("SELECT * FROM cards WHERE id = ?", (card_id,))
        if not rows:
            raise ApiError("unknown_ref", "no such card")
        return _card(rows[0])

    def standing(
        self, space_id: str, since: str
    ) -> tuple[list[Card], list[Card], dict[str, str], frozenset[str]]:
        """A project's cards as a turn is told of them: the waiting ones, newest first; the ones decided
        at or after `since`, last decided first; for a waiting card whose signed run did not go or may
        not have, what its latest receipt says; and which of them a turn that had read nothing from
        outside filed."""
        waiting = self._store.query(
            "SELECT * FROM cards WHERE space_id = ? AND state = 'waiting' ORDER BY rowid DESC", (space_id,)
        )
        decided = self._store.query(
            "SELECT * FROM cards WHERE space_id = ? AND state != 'waiting' AND resolved >= ?"
            " ORDER BY resolved DESC, rowid DESC",
            (space_id, since),
        )
        receipts = self._store.query(
            "SELECT r.card_id, r.outcome, r.reason FROM receipts r JOIN cards c ON c.id = r.card_id"
            " WHERE c.space_id = ? AND c.state = 'waiting' ORDER BY r.rowid",
            (space_id,),
        )
        latest = {r["card_id"]: (r["outcome"], r["reason"] or "") for r in receipts}
        unsent = {card: reason for card, (outcome, reason) in latest.items() if outcome != "ok"}
        clean = frozenset(r["id"] for r in [*waiting, *decided] if r["clean"])
        return [_card(r) for r in waiting], [_card(r) for r in decided], unsent, clean

    def list(self, state: CardState | None = None, space_id: str | None = None) -> list[Card]:
        """Newest first; `space_id` keeps one project's."""
        where: builtins.list[str] = []
        params: builtins.list[str] = []
        if state == "waiting":  # written out, so the few that wait are found by their own index
            where.append("state = 'waiting'")
        elif state is not None:
            where.append("state = ?")
            params.append(state)
        if space_id is not None:
            where.append("space_id = ?")
            params.append(space_id)
        clause = f" WHERE {' AND '.join(where)}" if where else ""
        # `+`: sorted after, or SQLite walks every card there ever was in rowid order to save the sort
        rows = self._store.query(f"SELECT * FROM cards{clause} ORDER BY +rowid DESC", tuple(params))
        return [_card(r) for r in rows]

    def decided(self, limit: int, space_id: str | None = None) -> builtins.list[Card]:
        """The cards that no longer wait, the last decided first, at most `limit`; `space_id` keeps one
        project's."""
        where, params = (" AND space_id = ?", (space_id,)) if space_id is not None else ("", ())
        rows = self._store.query(
            f"SELECT * FROM cards WHERE state != 'waiting'{where}"
            " ORDER BY COALESCE(resolved, created) DESC, rowid DESC LIMIT ?",
            (*params, limit),
        )
        return [_card(r) for r in rows]

    def decided_between(self, since: str, before: str) -> builtins.list[Card]:
        """The cards decided from `since` on and before `before`, in every project, as they came."""
        rows = self._store.query(
            "SELECT * FROM cards WHERE state != 'waiting' AND COALESCE(resolved, created) >= ?"
            " AND COALESCE(resolved, created) < ? ORDER BY COALESCE(resolved, created), rowid",
            (since, before),
        )
        return readable("a decided card", rows, _card)

    def waiting(self) -> builtins.list[Card]:
        """Every card that waits, in every project, the oldest first. One whose row cannot be read is left
        out and logged."""
        rows = self._store.query("SELECT * FROM cards WHERE state = 'waiting' ORDER BY rowid")
        return readable("a waiting card", rows, _card)


def _actor(args: Mapping[str, Any]) -> str:
    """Who a card's run is by: the person who signed it, or Athena on their standing word."""
    return "athena" if args.get("by_word") else "person"


def _edit(card: Card, edited: str) -> dict[str, Any]:
    """The card's args with the person's text, checked for its action. The same text is no edit."""
    limit = EDITABLE.get(card["action"])
    if limit is None:
        raise ApiError("bad_request", "only a twin's draft can be edited before it is signed")
    text = edited.strip()
    if not 1 <= len(text) <= limit:
        raise ApiError("bad_request", f"write the text in 1 to {limit} characters")
    args = dict(card["args"])
    if text == str(args.get("text", "")).strip():
        return args
    drafted = str(args.pop("drafted", args.get("text", "")))
    if text != drafted.strip():  # back to the draft's own words is no edit either
        args["drafted"] = drafted
    args["text"] = text
    return args

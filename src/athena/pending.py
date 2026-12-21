"""What waits on the person in a project when they come back to it (vision 3.4: "resume each with its own
goals, permissions and pending decisions").

`gather` reads the daemon's state for one project; `build` is pure over what it read and the time, so
the rules are tested without a daemon. Each item is one plain line and a reference:

- **twin_draft**: a twin's message, web message or note held for a signature (a waiting `twin_send`,
  `twin_send_web` or `twin_note` card). One whose send went unconfirmed says it may have gone already.
- **card**: any other card waiting for a signature.
- **unknown**: an action that may have happened, a receipt whose outcome is `unknown` (ADR 0041) that
  nothing settled since. Settled means: a later receipt with the same key says ok or failed; for a
  signed card, the card is listed itself while it waits; for a twin's automatic send, no mission keeps
  its key pending any more (the reconcile found it, or dropped it when the conversation moved on).
- **overdue_request**, **overdue_commitment**: a request or a promise still open past its due time
  (`report.compute.overdue`, read at `now`).
- **routine_failing**: an open project's routine, on, whose last run failed.
- **routine_missed**: a routine that missed runs while the daemon was asleep (ADR 0051), for a day.

Items come in that order of kinds (what waits on a signature first), oldest first within a kind (by
the instant, ADR 0061), at most PENDING_MAX; the counts count them all. A line names a recipient, a
page or a title, never a message's body.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import TYPE_CHECKING, Any

from athena.clock import iso
from athena.contracts import (
    PENDING_MAX,
    Card,
    PendingCounts,
    PendingItem,
    PendingKind,
    PendingView,
    Receipt,
    RecordItem,
    Routine,
)
from athena.gate import target_of
from athena.receipts import cut
from athena.records.kinds import EARLIEST, instant
from athena.report.compute import days_overdue, due_by, overdue

if TYPE_CHECKING:
    from athena.app import Daemon

#: The order kinds are listed in: what waits on a signature, what may have happened, what is late, then
#: the checks that are not working.
ORDER: tuple[PendingKind, ...] = (
    "twin_draft",
    "card",
    "unknown",
    "overdue_commitment",
    "overdue_request",
    "routine_failing",
    "routine_missed",
)
TWIN_CARDS = ("twin_send", "twin_send_web", "twin_note")
OVERDUE: tuple[PendingKind, ...] = ("overdue_commitment", "overdue_request")
LINE_MAX = 240
TITLE_MAX = 80


@dataclass(frozen=True)
class Inputs:
    """What `build` needs of one project, as `gather` read it."""

    space_id: str
    cards: list[Card] = field(default_factory=list)  # its waiting cards
    unknown: list[Receipt] = field(default_factory=list)  # its receipts whose outcome is unknown
    settled: frozenset[str] = frozenset()  # keys a later receipt settled (ok or failed)
    open_keys: frozenset[str] = frozenset()  # keys a twin's mission still keeps pending
    records: list[RecordItem] = field(default_factory=list)  # its latest requests and promises
    routines: list[Routine] = field(default_factory=list)  # its routines (none for a closed project)


def gather(daemon: Daemon, space_id: str) -> Inputs:
    """Reads one project's state for `build`."""
    cards = [c for c in daemon.gate.list("waiting") if c["space_id"] == space_id]
    store = daemon.store
    unknown = daemon.receipts.unknown(space_id)
    keys = {r["key"] for r in unknown}
    settled: set[str] = set()
    for key in keys:
        if any(r["outcome"] in ("ok", "failed") for r in daemon.receipts.by_key(key)):
            settled.add(key)
    open_keys: set[str] = set()
    records: list[RecordItem] = []
    routines: list[Routine] = []
    if space_id:
        for row in store.query("SELECT id FROM twins WHERE space_id = ?", (space_id,)):
            for mission in daemon.twins.rows("missions", row["id"]):
                pending = mission.get("_pending")
                if isinstance(pending, dict) and pending.get("key"):
                    open_keys.add(str(pending["key"]))
        kinds = set(daemon.records.kinds(space_id))
        for kind in ("request", "commitment"):
            if kind in kinds:
                records.extend(daemon.records.every(space_id, kind))  # every key (ADR 0061)
        if daemon.spaces.phase(space_id) != "closed":
            routines = daemon.routines.of_space(space_id)
    return Inputs(
        space_id=space_id,
        cards=cards,
        unknown=unknown,
        settled=frozenset(settled),
        open_keys=frozenset(open_keys),
        records=records,
        routines=routines,
    )


def _line(text: str) -> str:
    return cut(text, LINE_MAX)


def _title(text: Any) -> str:
    return cut(str(text or ""), TITLE_MAX)


def _card(card: Card) -> PendingItem:
    to = target_of(card)
    if card["action"] in TWIN_CARDS:
        what = "note" if card["action"] == "twin_note" else "message"
        where = f" for {to}" if card["action"] == "twin_note" and to else (f" to {to}" if to else "")
        if isinstance(card["args"].get("pending"), dict):
            line = (
                f"A twin's {what}{where} may have gone already; Athena looks in your Sent mail before it "
                "sends it again. It waits for your signature."
            )
        else:
            line = f"A twin's {what}{where} waits for your signature."
        return {"kind": "twin_draft", "ref": card["id"], "line": _line(line), "since": card["created"]}
    line = f"Waiting for your signature: {_title(card['label'])}"
    return {"kind": "card", "ref": card["id"], "line": _line(line), "since": card["created"]}


def _unknown(receipt: Receipt) -> PendingItem:
    target = f" ({receipt['target']})" if receipt["target"] else ""
    line = f"It may have happened: {_title(receipt['summary'] or receipt['action'])}{target}. Nobody heard "
    line += "whether it went, so check before trying again."
    return {"kind": "unknown", "ref": receipt["id"], "line": _line(line), "since": receipt["at"]}


def _late(days: int) -> str:
    if days == 0:
        return "it was due today"
    return f"{days} day{'s' if days != 1 else ''} overdue"


def _record(item: RecordItem, now: datetime) -> PendingItem | None:
    body = item["body"]
    days = days_overdue(body, now)
    if not overdue(body, now) or days is None:
        return None
    due = str(body.get("due", ""))
    what = _title(body.get("what"))
    if item["kind"] == "commitment":
        line = (
            f"Promise past due: {_title(body.get('promised_by'))} promised {_title(body.get('promised_to'))} "
            f"“{what}” by {due}; {_late(days)}."
        )
        kind: PendingKind = "overdue_commitment"
    else:
        line = f"Request past due: {_title(body.get('asked_by'))} asked for “{what}” by {due}; {_late(days)}."
        kind = "overdue_request"
    return {"kind": kind, "ref": item["id"], "line": _line(line), "since": due}


def _routines(routine: Routine) -> list[PendingItem]:
    out: list[PendingItem] = []
    last = routine.get("last_run")
    if routine["state"] == "on" and last is not None and last["outcome"] == "failed":
        note = f" {last['note']}" if last.get("note") else ""
        out.append(
            {
                "kind": "routine_failing",
                "ref": routine["id"],
                "line": _line(f"{routine['name']} failed on its last run.{note}"),
                "since": last["started"],
            }
        )
    asleep = routine.get("asleep")
    if asleep is not None:
        n = asleep["missed"]
        runs = f"{n} run{'s' if n != 1 else ''}"
        line = f"{routine['name']} missed {runs} while Athena was asleep; it caught up once."
        out.append(
            {"kind": "routine_missed", "ref": routine["id"], "line": _line(line), "since": asleep["until"]}
        )
    return out


def _since(item: PendingItem) -> datetime:
    """When an item began, as an instant (ADR 0061): a request or a promise from its due time, anything
    else from its stamp. `10:00+02:00` comes before `09:30Z`."""
    since = item.get("since", "")
    when = due_by(since) if item["kind"] in OVERDUE else instant(since)
    return when or EARLIEST


def build(inputs: Inputs, now: datetime) -> PendingView:
    """What waits on the person in one project at `now`. Pure."""
    items: list[PendingItem] = [_card(c) for c in inputs.cards]
    waiting = {c["id"] for c in inputs.cards}
    for receipt in inputs.unknown:
        if receipt["key"] in inputs.settled:
            continue
        if receipt.get("card_id") in waiting:  # the card says it, while it waits
            continue
        if receipt["actor"] == "twin" and receipt["key"] not in inputs.open_keys:
            continue  # its mission settled it against Sent mail, or let it go
        items.append(_unknown(receipt))
    for record in inputs.records:
        late = _record(record, now)
        if late is not None:
            items.append(late)
    for routine in inputs.routines:
        items.extend(_routines(routine))
    rank = {kind: n for n, kind in enumerate(ORDER)}
    items.sort(key=lambda i: (rank[i["kind"]], _since(i)))
    return {
        "space_id": inputs.space_id,
        "items": items[:PENDING_MAX],
        "counts": counts(items),
        "at": iso(now),
    }


def counts(items: list[PendingItem]) -> PendingCounts:
    def n(*kinds: PendingKind) -> int:
        return sum(1 for i in items if i["kind"] in kinds)

    return {
        "total": len(items),
        "cards": n("card"),
        "drafts": n("twin_draft"),
        "unknown": n("unknown"),
        "overdue": n("overdue_request", "overdue_commitment"),
        "routines": n("routine_failing", "routine_missed"),
    }


def view(daemon: Daemon, space_id: str, now: datetime) -> PendingView:
    return build(gather(daemon, space_id), now)

"""What waits on the person in a project when they come back to it (vision 3.4: "resume each with its own
goals, permissions and pending decisions").

`gather` reads the daemon's state for one project; `build` is pure over what it read and the time, so
the rules are tested without a daemon. Each item is one plain line and a reference:

- **twin_draft**: a twin's message, web message or note held for a signature (a waiting `twin_send`,
  `twin_send_web` or `twin_note` card). One whose send went unconfirmed says it may have gone already.
- **card**: any other card waiting for a signature. One whose run may already have happened says so.
- **unknown**: an action that may have happened: a key (one action's attempts, ADR 0056) whose newest
  `unknown` receipt (ADR 0041) has no `ok` after it. The latest outcome per key decides (ADR 0061):
  - an `ok` settles every `unknown` before it: it went;
  - a `failed` attempt ends only itself: a refused re-send says nothing of the try before it, and a
    failure before an uncertain try never hides it;
  - a key is one line, its newest `unknown` receipt, and none while a waiting card of the project
    carries it: the card says it may have gone already. Declined, the card no longer does, and the
    receipt is listed again;
  - a twin's automatic send is listed only while a mission keeps its key pending (the reconcile found
    it, or let it go when the conversation moved on).
- **overdue_request**, **overdue_commitment**: a request or a promise still open past its due time
  (`report.compute.overdue`, read at `now`).
- **day**, **behind**: what stands on the project's page and has its day, or is behind it and still open
  (ADR 0188, `called.py`): one item for each, however many things. What the page keeps from somebody is
  told without a word of it.
- **routine_failing**: an open project's routine, on, whose newest completed run failed. It stays
  until a run works: a skip after it does not hide it (ADR NEXT-t).
- **routine_blocked**: one that only the person can end (`reason`): signed out, her browser closed, no
  engine, a budget reached. It is the routine's one line while it holds. `plan_low` ends by itself.
- **routine_missed**: a routine that missed runs while the daemon was asleep (ADR 0051), for a day. It
  is told and never counted, and says it caught up only when a run finished after waking. One that
  cannot run at all yet (no page set, a site not trusted) has no such line.

Items come in that order of kinds (what waits on a signature first), oldest first within a kind (by
the instant, ADR 0061), at most PENDING_MAX; the counts count every one the person can act on. A line
names a recipient, a page or a title, never a message's body.
"""

from __future__ import annotations

import json
from collections.abc import Container, Iterable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import TYPE_CHECKING, Any

from athena import called, clock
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
    SkipReason,
)
from athena.gate import target_of
from athena.receipts import cut
from athena.records.kinds import EARLIEST, instant
from athena.report.compute import day_begins, days_overdue, due_by, overdue
from athena.routines.store import NEEDS_PAGE, Standing
from athena.store import readable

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
    "day",
    "behind",
    "routine_failing",
    "routine_blocked",
    "routine_missed",
)
#: Every kind but a missed run, which asks nothing of the person.
COUNTED = tuple(kind for kind in ORDER if kind != "routine_missed")
BLOCKED_WORDS: dict[SkipReason, str] = {
    "signed_out": "is waiting: the site asked you to sign in again.",
    "no_browser": "is waiting: her browser is closed. Open Athena's desktop app.",
    "no_engine": "is waiting: Athena has no engine to work with. Choose one in Settings.",
    "budget_reached": "is held: this month's budget is reached. Ask Athena to raise it.",
}
TWIN_CARDS = ("twin_send", "twin_send_web", "twin_note")
OVERDUE: tuple[PendingKind, ...] = ("overdue_commitment", "overdue_request")
LINE_MAX = 240
TITLE_MAX = 80


@dataclass(frozen=True)
class Inputs:
    """What `build` needs of one project, as `gather` read it."""

    space_id: str
    cards: list[Card] = field(default_factory=list)  # its waiting cards
    unknown: list[Receipt] = field(default_factory=list)  # its unknown receipts, oldest first
    settled: frozenset[str] = frozenset()  # keys an `ok` came after the newest `unknown` of (it went)
    open_keys: frozenset[str] = frozenset()  # keys a twin's mission still keeps pending
    records: list[RecordItem] = field(default_factory=list)  # its latest requests and promises
    routines: list[Routine] = field(default_factory=list)  # its routines (none for a closed project)
    standings: dict[str, Standing] = field(default_factory=dict)  # by routine: failing or blocked
    lines: list[called.Line] = field(default_factory=list)  # what its page calls for


def _held(mission: dict[str, Any]) -> str:
    """The key of the send a twin's mission keeps pending; "" when it keeps none."""
    pending = mission.get("_pending")
    return str(pending.get("key") or "") if isinstance(pending, dict) else ""


def gather(daemon: Daemon, space_id: str, now: datetime | None = None) -> Inputs:
    """Reads one project's state for `build`, at `now` (the clock's time when not given)."""
    cards = daemon.gate.list("waiting", space_id)
    store = daemon.store
    unknown = daemon.receipts.unknown(space_id)
    settled = daemon.receipts.went(space_id) if unknown else set()
    open_keys: set[str] = set()
    records: list[RecordItem] = []
    routines: list[Routine] = []
    standings: dict[str, Standing] = {}
    lines: list[called.Line] = []
    if space_id:
        for row in store.query("SELECT id FROM twins WHERE space_id = ?", (space_id,)):
            open_keys |= {key for m in daemon.twins.rows("missions", row["id"]) if (key := _held(m))}
        kinds = set(daemon.records.kinds(space_id))
        for kind in ("request", "commitment"):
            if kind in kinds:
                records.extend(daemon.records.every(space_id, kind))  # every key (ADR 0061)
        lines = called.lines(daemon, now or clock.now(), space_id)
        if daemon.spaces.phase(space_id) != "closed":
            routines = daemon.routines.of_space(space_id, now)
            standings = {s.routine_id: s for s in daemon.routines.standing(space_id)}
    return Inputs(
        space_id=space_id,
        cards=cards,
        unknown=unknown,
        settled=frozenset(settled),
        open_keys=frozenset(open_keys),
        records=records,
        routines=routines,
        standings=standings,
        lines=lines,
    )


def _line(text: str) -> str:
    return cut(text, LINE_MAX)


def _title(text: Any) -> str:
    return cut(str(text or ""), TITLE_MAX)


def tried(args: dict[str, Any]) -> bool:
    """Whether a waiting card's action may already have happened: a run cut off (`interrupted`), or a
    send nobody heard back from (`pending`, `resend`)."""
    return (
        isinstance(args.get("interrupted"), dict)
        or isinstance(args.get("pending"), dict)
        or args.get("resend") is True
    )


def _card(card: Card) -> PendingItem:
    to = target_of(card)
    if card["action"] in TWIN_CARDS:
        what = "note" if card["action"] == "twin_note" else "message"
        where = f" for {to}" if card["action"] == "twin_note" and to else (f" to {to}" if to else "")
        if tried(card["args"]):
            line = (
                f"A twin's {what}{where} may have gone already; Athena looks in your Sent mail before it "
                "sends it again. It waits for your signature."
            )
        else:
            line = f"A twin's {what}{where} waits for your signature."
        return {"kind": "twin_draft", "ref": card["id"], "line": _line(line), "since": card["created"]}
    line = f"Waiting for your signature: {_title(card['label'])}"
    if tried(card["args"]):
        line = f"It may have happened already; signing tries it a second time: {_title(card['label'])}"
    return {"kind": "card", "ref": card["id"], "line": _line(line), "since": card["created"]}


def _unknown(receipt: Receipt) -> PendingItem:
    target = f" ({receipt['target']})" if receipt["target"] else ""
    line = f"It may have happened: {_title(receipt['summary'] or receipt['action'])}{target}. Nobody heard "
    line += "whether it went, so check before trying again."
    return {"kind": "unknown", "ref": receipt["id"], "line": _line(line), "since": receipt["at"]}


def _late(days: int) -> str:
    """`days` as `days_overdue` counts them: the local calendar days since the day it was due."""
    if days == 0:
        return "it was due today"
    if days == 1:
        return "it was due yesterday"
    return f"{days} days overdue"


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


_WHEN = {"today": "today", "tomorrow": "tomorrow", "near": "coming near", "behind": "behind its day"}


def _called(line: called.Line) -> PendingItem:
    first, n = line.things[0], len(line.things)
    when = f"drafted by Athena for {line.when}" if first.hers else _WHEN[line.when]
    if line.sealed:
        text = f"On its page, {when}: open it to see what."
    else:
        more = f" and {n - 1} more" if n > 1 else ""
        text = f"On its page, {when}: {_title(first.title)}{more}."
    return {
        "kind": "behind" if line.when == "behind" else "day",
        "ref": "" if line.sealed else first.ref,
        "line": _line(text),
        "since": iso(day_begins(date.fromisoformat(first.day))),
    }


def _caught_up(routine: Routine, woke: str) -> bool:
    """Whether a run finished after waking: nothing else says it caught up."""
    after = instant(woke)
    last = routine.get("last_run")
    done = [routine.get("last_success"), last if last and last["outcome"] == "partial" else None]
    if last and last["outcome"] == "ran":
        done.append(last)
    for run in done:
        ended = instant(run.get("ended", run["started"])) if run else None
        if after and ended and ended >= after:
            return True
    return False


def _routines(routine: Routine, standing: Standing | None) -> list[PendingItem]:
    out: list[PendingItem] = []
    name = routine["name"]
    if standing is not None and standing.blocked is not None:
        run = standing.blocked
        reason = run["reason"]
        line = f"{name} {BLOCKED_WORDS[reason]}"
        if reason == "budget_reached" and run.get("note"):
            line += f" {run['note']}"
        if standing.failed is not None:
            line += " Its last full run failed."
        out.append(
            {
                "kind": "routine_blocked",
                "ref": routine["id"],
                "line": _line(line),
                "since": run["started"],
                "reason": reason,
            }
        )
    elif standing is not None and standing.failed is not None:
        note = f" {standing.failed['note']}" if standing.failed.get("note") else ""
        out.append(
            {
                "kind": "routine_failing",
                "ref": routine["id"],
                "line": _line(f"{name} failed on its last run.{note}"),
                "since": standing.failed["started"],
            }
        )
    asleep = routine.get("asleep")
    cannot_run = "trust" in routine or (routine["kind"] in NEEDS_PAGE and not routine.get("url"))
    if asleep is not None and not cannot_run:
        n = asleep["missed"]
        runs = f"{n} run{'s' if n != 1 else ''}"
        line = f"{name} missed {runs} while Athena was asleep"
        line += "; it caught up once." if _caught_up(routine, asleep["until"]) else "."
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


def unsettled(
    unknown: Iterable[Receipt], waiting: Container[str], settled: Container[str], open_keys: Container[str]
) -> list[Receipt]:
    """Of one project's `unknown` receipts, oldest first, those that may still have happened: per key its
    newest. `waiting`: its waiting cards; `settled` and `open_keys` as in `Inputs`. Pure."""
    newest: dict[str, Receipt] = {}  # per key, its newest unknown receipt: one line for one action
    carried: set[str] = set()  # keys a waiting card carries
    for receipt in unknown:
        newest[receipt["key"]] = receipt
        if receipt.get("card_id") in waiting:
            carried.add(receipt["key"])
    return [
        receipt
        for key, receipt in newest.items()
        if key not in settled  # an ok came after it: it went
        and key not in carried  # the card says it, while it waits
        # a twin's: its mission settled it against Sent mail, or let it go
        and not (receipt["actor"] == "twin" and key not in open_keys)
    ]


def build(inputs: Inputs, now: datetime) -> PendingView:
    """What waits on the person in one project at `now`. Pure."""
    items: list[PendingItem] = [_card(c) for c in inputs.cards]
    waiting = {c["id"] for c in inputs.cards}
    for receipt in unsettled(inputs.unknown, waiting, inputs.settled, inputs.open_keys):
        items.append(_unknown(receipt))
    for record in inputs.records:
        late = _record(record, now)
        if late is not None:
            items.append(late)
    items.extend(_called(line) for line in inputs.lines)
    for routine in inputs.routines:
        items.extend(_routines(routine, inputs.standings.get(routine["id"])))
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
        "total": n(*COUNTED),
        "cards": n("card"),
        "drafts": n("twin_draft"),
        "unknown": n("unknown"),
        "overdue": n("overdue_request", "overdue_commitment"),
        "days": n("day", "behind"),
        "routines": n("routine_failing", "routine_blocked"),
    }


def view(daemon: Daemon, space_id: str, now: datetime) -> PendingView:
    if daemon.spaces.is_need(space_id):  # LIFECYCLE.md §1: a need is no project and nothing waits in it
        return build(Inputs(space_id), now)
    return build(gather(daemon, space_id, now), now)


# --- every project at once (ADR 0061) ---------------------------------------------------------------

#: Waiting cards per project, a twin's draft or another card (the partial index `cards_waiting`).
WAITING = (
    "SELECT space_id, action IN (?, ?, ?) AS twin, COUNT(*) AS n FROM cards WHERE state = 'waiting'"
    " GROUP BY space_id, twin"
)
#: What may have happened per project, by `build`'s rules: per key its newest `unknown` receipt in the
#: project (the partial index `receipts_unknown`), unless an `ok` came after it (WENT), a waiting card
#: of the project carries the key, or it is a twin's send no mission keeps pending.
UNKNOWN = """
WITH unk AS (
  SELECT space_id, idem_key, actor,
         ROW_NUMBER() OVER (PARTITION BY space_id, idem_key ORDER BY at DESC, rowid DESC) AS nth
  FROM receipts WHERE outcome = 'unknown'
),
went AS (
  SELECT idem_key FROM receipts WHERE idem_key IN (SELECT idem_key FROM unk) GROUP BY idem_key
  HAVING MAX(CASE WHEN outcome = 'ok' THEN rowid END) > MAX(CASE WHEN outcome = 'unknown' THEN rowid END)
),
carried AS (
  SELECT DISTINCT r.space_id, r.idem_key FROM receipts r JOIN cards c ON c.id = r.card_id
  WHERE r.outcome = 'unknown' AND c.state = 'waiting' AND c.space_id = r.space_id
),
held AS (
  SELECT t.space_id, CAST(json_extract(m.body, '$._pending.key') AS TEXT) AS idem_key
  FROM twin_missions m JOIN twins t ON t.id = m.owner
  WHERE t.space_id != '' AND json_type(m.body, '$._pending') = 'object'
)
SELECT u.space_id, COUNT(*) AS n FROM unk u
WHERE u.nth = 1
  AND u.idem_key NOT IN (SELECT idem_key FROM went)
  AND NOT EXISTS (SELECT 1 FROM carried c WHERE c.space_id = u.space_id AND c.idem_key = u.idem_key)
  AND (u.actor != 'twin' OR EXISTS (
    SELECT 1 FROM held h WHERE h.space_id = u.space_id AND h.idem_key = u.idem_key AND h.idem_key != ''))
GROUP BY u.space_id
"""


#: The missions that keep a send pending, each with its twin's project.
SENDING = (
    "SELECT t.space_id, m.body FROM twin_missions m JOIN twins t ON t.id = m.owner"
    " WHERE t.space_id != '' AND instr(m.body, '\"_pending\"')"
)


@dataclass(frozen=True)
class Everywhere:
    """What waits on the person in every space at one moment, and what is still to come due there."""

    cards: list[Card]  # waiting for a signature, the oldest first
    unknown: list[Receipt]  # what may have happened, one per action
    records: list[RecordItem]  # requests, promises and events still open: late, or to come by the time asked
    standings: list[Standing]  # the routines of every project that is not closed
    lines: list[called.Line]  # what the pages of the projects call for


def everywhere(daemon: Daemon, now: datetime, until: datetime) -> Everywhere:
    """What `gather` reads of one project, read of every space in grouped reads (ADR 0061), by the same rules:
    for Home, which lists what `counts_all` counts. A row that cannot be read is left out and logged. Which of
    the records are late is `report.compute.overdue`'s to say, and which routine waits its standing's. Of the
    records only those that may be late at `now` or come by `until`."""
    cards = daemon.gate.waiting()
    receipts = daemon.receipts.unknown()
    waiting: dict[str, set[str]] = {}
    for card in cards:
        waiting.setdefault(card["space_id"], set()).add(card["id"])
    mine: dict[str, list[Receipt]] = {}
    for receipt in receipts:
        mine.setdefault(receipt["space_id"], []).append(receipt)
    held: dict[str, set[str]] = {}
    if any(r["actor"] == "twin" for r in receipts):  # only a twin's send is settled by its mission
        found = daemon.store.query(SENDING)
        for space_id, key in readable(
            "a mission", found, lambda r: (r["space_id"], _held(json.loads(r["body"])))
        ):
            held.setdefault(space_id, set()).add(key)
    settled = daemon.receipts.went() if receipts else set()
    unknown = [
        receipt
        for space_id, of_it in mine.items()
        for receipt in unsettled(of_it, waiting.get(space_id, ()), settled, held.get(space_id, ()))
    ]
    return Everywhere(
        cards=cards,
        unknown=unknown,
        records=daemon.records.open_everywhere(("request", "commitment", "event"), *_days_around(now, until)),
        standings=daemon.routines.standing(),
        lines=called.lines(daemon, now),
    )


def _days_around(now: datetime, until: datetime) -> tuple[str, str]:
    """The last day and the first that a record read for `now` to `until` may name, with a margin each way
    for the places its time can be written in; `overdue`, and Home, decide."""
    margin = timedelta(days=2)
    return (until + margin).date().isoformat(), (now - margin).date().isoformat()


def counts_all(daemon: Daemon, now: datetime) -> dict[str, PendingCounts]:
    """What waits in every project at `now`, counted (ADR 0061): the counts `view` gives each project, in
    grouped reads whose number does not grow with the projects (cards, receipts, requests and promises,
    routines). A project where nothing waits is not in it."""
    store = daemon.store
    tally: dict[str, dict[PendingKind, int]] = {}

    def add(space_id: str, kind: PendingKind, n: int = 1) -> None:
        kinds = tally.setdefault(space_id, {})
        kinds[kind] = kinds.get(kind, 0) + n

    for r in store.query(WAITING, TWIN_CARDS):
        add(r["space_id"], "twin_draft" if r["twin"] else "card", int(r["n"]))
    for r in store.query(UNKNOWN):
        add(r["space_id"], "unknown", int(r["n"]))
    late, _ = _days_around(now, now)
    for item in daemon.records.open_everywhere(("request", "commitment"), late):
        if item["space_id"] and overdue(item["body"], now):
            add(item["space_id"], "overdue_commitment" if item["kind"] == "commitment" else "overdue_request")
    for standing in daemon.routines.standing():
        if standing.blocked is not None:
            add(standing.space_id, "routine_blocked")
        elif standing.failed is not None:
            add(standing.space_id, "routine_failing")
    for line in called.lines(daemon, now):
        add(line.space_id, "behind" if line.when == "behind" else "day")
    return {space_id: _counted(kinds) for space_id, kinds in tally.items() if sum(kinds.values())}


def _counted(kinds: dict[PendingKind, int]) -> PendingCounts:
    def n(*names: PendingKind) -> int:
        return sum(kinds.get(name, 0) for name in names)

    return {
        "total": n(*COUNTED),
        "cards": n("card"),
        "drafts": n("twin_draft"),
        "unknown": n("unknown"),
        "overdue": n("overdue_request", "overdue_commitment"),
        "days": n("day", "behind"),
        "routines": n("routine_failing", "routine_blocked"),
    }

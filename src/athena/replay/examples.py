"""Owner-judged examples (ADR 0053): every twin draft the person judged becomes one example of its project.

Where a draft is judged:
- **a mission's held draft** (a `twin_send` card): signed as it was (`yes`), signed with the person's
  edit (`edited`, their words kept), or declined (`no`). A draft set aside (`superseded`) was never
  judged and is forgotten;
- **a rehearsal's draft**, marked `me` (`yes`), `edited` (their words) or `not_me` (`no`). A mark can
  change while that rehearsal is the latest, and the example changes with it.

When a draft is held or played, what it read is kept beside it as it was (`example_drafts`): the
system text and the conversation as the model saw them (fenced), the draft, its ruling with its facts
(confidence, risks, the reason it waits, the bar), what its claims may rest on (ADR 0037), and the
channel's rules on who and what that held there (ADR 0047), each with its recipient read then, while the
address is still there (`kept_rules`, ADR 0063). Nothing
of it is shown or exported. When the person judges the draft, all of it passes through one redactor
(`redact`) and is kept as the example (`examples`); a mission's raw copy goes then, a rehearsal's when
the next rehearsal starts. A raw copy nobody judged goes after PENDING_DAYS, and the newest EXAMPLES_MAX
examples of a project are kept.

Keeping an example never stops a draft: every write here is logged when it fails, never raised.
"""

from __future__ import annotations

import hashlib
import json
import logging
import sqlite3
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from datetime import timedelta
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.clock import iso, now_iso
from athena.contracts import (
    EXAMPLES_MAX,
    ExampleSource,
    ExampleVerdict,
    JudgedExample,
    TwinMark,
    TwinRule,
)
from athena.errors import ApiError
from athena.replay.redact import Redactor
from athena.twins.decide import addressed, holding

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

PENDING_DAYS = 30  # a raw copy nobody judged goes after this long
EXAMPLE_PREFIX = "ex_"
#: A rehearsal's mark as an example's verdict.
MARKED: dict[TwinMark, ExampleVerdict] = {"me": "yes", "edited": "edited", "not_me": "no"}


@dataclass(frozen=True)
class Drafted:
    """One draft as it was made, raw: what the model read, what it wrote, how it was ruled, and what its
    claims may rest on. Kept only until the person judges it."""

    engine: str
    model: str
    kind: str  # first_message or reply
    channel: str
    bar: int  # the channel's bar then; a replay rules as if on Auto at this bar
    with_: str  # who it writes to, as the mission names them
    draft: str
    decision: str  # sent_alone or waits
    reason: str | None
    confidence: int
    risks: list[str]
    system: str
    user: str
    mine: str  # the person's own words, joined (ADR 0037)
    thread: str  # the conversation, both sides, joined
    theirs: list[str]  # the other side's messages, read for steering
    people: list[str]  # the addresses the conversation names
    to: str  # the one address it writes to; "" in a rehearsal
    their_last: str
    nevers: list[str]
    names: list[str]  # the names the headers give, for the redactor
    #: The channel's rules that held where it was written (`kept_rules`); None when an older build kept
    #: the draft without them, and a replay then reads its rules as unknown (ADR 0063).
    rules: list[dict[str, Any]] | None = None


def kept_rules(rules: Iterable[TwinRule], thread: str, to: str | None) -> list[dict[str, Any]]:
    """The channel's rules that hold where a draft was written (ADR 0047), as a replay reads them with
    no address (ADR 0063): each one's topics as they are (`ask`, `topics`), and, for a rule that names
    who it may write to, whether the recipient `to` is one of them (`to_ok`), read now while the
    address is still there. A draft to nobody (`to` None: a rehearsal) reads no rule on recipients."""
    out: list[dict[str, Any]] = []
    for rule in holding(rules, thread):
        kept: dict[str, Any] = {"ask": list(rule.get("ask", [])), "topics": list(rule.get("topics", []))}
        if to is not None and rule.get("to"):
            kept["to_ok"] = addressed(to, rule.get("to", []))
        out.append(kept)
    return out


def example_id(ref: str) -> str:
    """One example per judged draft: its id comes from the draft's, so a changed mark keeps it."""
    return EXAMPLE_PREFIX + hashlib.sha256(ref.encode("utf-8")).hexdigest()[:12]


# --- keeping and judging -----------------------------------------------------------------------------


def held(daemon: Daemon, space_id: str, source: ExampleSource, ref: str, drafted: Drafted) -> None:
    """Keeps what a held (or practice) draft read, raw, until the person judges it."""
    try:
        cutoff = iso(clock.now() - timedelta(days=PENDING_DAYS))
        with daemon.store.tx() as db:
            db.execute(
                "INSERT INTO example_drafts(ref, space_id, source, created, body) VALUES (?,?,?,?,?) "
                "ON CONFLICT(ref) DO UPDATE SET body = excluded.body, created = excluded.created",
                (ref, space_id, source, now_iso(), json.dumps(asdict(drafted))),
            )
            db.execute("DELETE FROM example_drafts WHERE created < ?", (cutoff,))
    except (sqlite3.Error, TypeError, ValueError) as e:
        log.warning("a draft's context was not kept for an example (%s)", type(e).__name__)


def judged(daemon: Daemon, ref: str, verdict: ExampleVerdict, words: str | None = None) -> str | None:
    """The person judged the draft `ref`: it becomes (or, for a changed mark, stays) one redacted example.
    `words` is what they sent instead when they edited it. Answers the example's id, or None when the
    draft's context was never kept (an older build held it) or keeping it failed."""
    try:
        rows = daemon.store.query("SELECT * FROM example_drafts WHERE ref = ?", (ref,))
        if not rows:
            return None
        row = rows[0]
        raw = Drafted(**json.loads(row["body"]))
        body = _redacted(raw, verdict, words if verdict == "edited" else None)
        found = example_id(ref)
        now = now_iso()
        with daemon.store.tx() as db:
            db.execute(
                "INSERT INTO examples(id, space_id, ref, source, verdict, created, judged, body) "
                "VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET verdict = excluded.verdict, "
                "judged = excluded.judged, body = excluded.body",
                (found, row["space_id"], ref, row["source"], verdict, row["created"], now, json.dumps(body)),
            )
            if row["source"] == "mission":  # judged once: the raw copy goes now
                db.execute("DELETE FROM example_drafts WHERE ref = ?", (ref,))
            db.execute(
                "DELETE FROM examples WHERE space_id = ? AND id NOT IN (SELECT id FROM examples "
                "WHERE space_id = ? ORDER BY judged DESC, rowid DESC LIMIT ?)",
                (row["space_id"], row["space_id"], EXAMPLES_MAX),
            )
        return found
    except (sqlite3.Error, TypeError, ValueError, KeyError) as e:
        log.warning("a judged draft was not kept as an example (%s)", type(e).__name__)
        return None


def forget(daemon: Daemon, ref: str) -> None:
    """A draft nobody will judge (set aside): its raw copy goes."""
    try:
        daemon.store.run("DELETE FROM example_drafts WHERE ref = ?", (ref,))
    except sqlite3.Error as e:
        log.warning("a draft's context was not dropped (%s)", type(e).__name__)


def forget_practice(daemon: Daemon, mission_id: str) -> None:
    """A rehearsal replaced by the next one: its raw copies go; its judged examples stay."""
    try:
        daemon.store.run("DELETE FROM example_drafts WHERE ref LIKE ?", (f"{mission_id}-%",))
    except sqlite3.Error as e:
        log.warning("a rehearsal's contexts were not dropped (%s)", type(e).__name__)


def _redacted(raw: Drafted, verdict: ExampleVerdict, words: str | None) -> dict[str, Any]:
    """The example as kept: every text through one redactor, in a fixed order."""
    redactor = Redactor()
    texts: list[str] = [raw.system, raw.user, raw.draft, words or "", raw.with_, raw.to, raw.their_last]
    texts += [*raw.risks, raw.mine, raw.thread, *raw.theirs, *raw.people, *raw.nevers]
    redactor.learn([*raw.names, raw.with_], texts)
    r = redactor.text
    body: dict[str, Any] = {
        "engine": raw.engine,
        "model": raw.model,
        "kind": raw.kind,
        "channel": raw.channel,
        "bar": raw.bar,
        "context": {"system": r(raw.system), "user": r(raw.user)},
        "draft": r(raw.draft),
        "ruling": {
            "decision": raw.decision,
            "confidence": raw.confidence,
            "risks": redactor.texts(raw.risks),
            **({"reason": raw.reason} if raw.reason else {}),
        },
        "grounds": {
            "with": r(raw.with_),
            "to": r(raw.to),
            "their_last": r(raw.their_last),
            "mine": r(raw.mine),
            "thread": r(raw.thread),
            "theirs": redactor.texts(raw.theirs),
            "people": redactor.texts(raw.people),
            "nevers": redactor.texts(raw.nevers),
        },
    }
    if words is not None:
        body["words"] = r(words)
    if raw.rules is not None:  # the topics through the same stand-ins as the words they are looked for in
        body["rules"] = [
            {
                "ask": redactor.texts(rule.get("ask", [])),
                "topics": redactor.texts(rule.get("topics", [])),
                **({"to_ok": bool(rule["to_ok"])} if "to_ok" in rule else {}),
            }
            for rule in raw.rules
        ]
    body["redacted"] = dict(redactor.counts())
    return body


# --- reading ------------------------------------------------------------------------------------------


def _view(row: sqlite3.Row, *, context: bool) -> JudgedExample:
    body = json.loads(row["body"])
    out: dict[str, Any] = {
        "id": row["id"],
        "space_id": row["space_id"],
        "source": row["source"],
        "verdict": row["verdict"],
        "created": row["created"],
        "judged": row["judged"],
        "kind": body["kind"],
        "channel": body["channel"],
        "bar": body["bar"],
        "engine": body["engine"],
        "model": body["model"],
        "draft": body["draft"],
        "ruling": body["ruling"],
        "redacted": body["redacted"],
        "context_chars": len(body["context"]["system"]) + len(body["context"]["user"]),
    }
    if "words" in body:
        out["words"] = body["words"]
    if context:
        out["context"] = body["context"]
    return cast("JudgedExample", out)


def listing(daemon: Daemon, space_id: str) -> list[JudgedExample]:
    """The project's examples, newest judgement first, without what the model read."""
    daemon.spaces.get(space_id)
    rows = daemon.store.query(
        "SELECT * FROM examples WHERE space_id = ? ORDER BY judged DESC, rowid DESC", (space_id,)
    )
    return [_view(r, context=False) for r in rows]


def one(daemon: Daemon, space_id: str, ex_id: str) -> JudgedExample:
    """One example with what the model read, redacted: what a replay sends to an engine."""
    daemon.spaces.get(space_id)
    rows = daemon.store.query("SELECT * FROM examples WHERE id = ? AND space_id = ?", (ex_id, space_id))
    if not rows:
        raise ApiError("unknown_ref", "there is no such example in this project")
    return _view(rows[0], context=True)


def delete(daemon: Daemon, space_id: str, ex_id: str) -> None:
    """The person takes an example out: it is never replayed again."""
    daemon.spaces.get(space_id)
    if daemon.store.run("DELETE FROM examples WHERE id = ? AND space_id = ?", (ex_id, space_id)) == 0:
        raise ApiError("unknown_ref", "there is no such example in this project")


def stored(daemon: Daemon, space_id: str, ids: Iterable[str] | None = None) -> list[dict[str, Any]]:
    """The examples a replay reads, newest judgement first: each body with its id and verdict."""
    wanted = set(ids) if ids is not None else None
    return [e for e in corpus(daemon, space_id)[0] if wanted is None or e["id"] in wanted]


def corpus(daemon: Daemon, space_id: str) -> tuple[list[dict[str, Any]], str]:
    """(every example of the project as `stored` answers them, their digest), from one read: the
    digest is of exactly the examples answered (ADR 0063)."""
    rows = daemon.store.query(
        "SELECT * FROM examples WHERE space_id = ? ORDER BY judged DESC, rowid DESC", (space_id,)
    )
    found = [
        {**json.loads(r["body"]), "id": r["id"], "verdict": r["verdict"], "source": r["source"]} for r in rows
    ]
    return found, _digest(rows)


def digest(daemon: Daemon, space_id: str) -> str:
    """The digest of the project's examples as they are now (ADR 0063): it moves when one is judged,
    its mark or words change, or it is taken out. A replay keeps the one it read; a pass holds only
    while they are the same."""
    return _digest(
        daemon.store.query("SELECT id, verdict, judged, body FROM examples WHERE space_id = ?", (space_id,))
    )


def _digest(rows: Iterable[sqlite3.Row]) -> str:
    """Each example's id, verdict, judgement stamp and kept body, in id order, hashed. The body and the
    verdict are read too: a stamp is to the second, and a mark changed within it must still show."""
    lines = sorted(
        "\t".join((r["id"], r["verdict"], r["judged"], hashlib.sha256(r["body"].encode("utf-8")).hexdigest()))
        for r in rows
    )
    return hashlib.sha256("\n".join(lines).encode("utf-8")).hexdigest()[:16]

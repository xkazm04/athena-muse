"""What she did without being asked at that moment, read out of what each part of her keeps (ADR 0197):
it has no table of its own, so what is forgotten or erased there is gone from here too.

What each source says, and by which columns:

- **`agent_runs`**: `night` is set on a run the night started by itself; one the person started has none.
  Why is the goal's title (`body.title`), what came of it `status` with `body.reason_code`, when `body.ended`.
- **`routine_runs`**: a schedule's look. Why is the routine's `name`; what came of it `outcome` with what the
  body keeps for the daemon (`new`, `changed`, `newest`, `start`, `unread`, `moved`). A look somebody asked
  for (`asked`, Run now) is not hers, nor is one that never began for a reason that passes by itself. Looks
  of one schedule that came to the same, one after another, are one item with their count: that is counted
  over all the looks that are kept, so the page an item stands on does not change it.
- **`memory` and `memory_was`**: a fact `by` her with no `card_id`, and one she ended (`ended_by`) when the
  fact in its place stood already. No column says why, nor whether the person had asked her to keep it. What
  lies in the trash is not told: its words are to go.
- **`receipts`**: `actor` `athena`, or `routine`, which is her hand in a schedule. No column says why.

Her twins are not in it: they write as the person, keep receipts of their own (`twin`) and have their page."""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any
from urllib.parse import urlsplit

from athena import clock, memory_past
from athena.codes import Said, said
from athena.contracts import CORE_ITEM, AloneItem, AloneKind, AloneList, AloneOutcome, Phrase
from athena.errors import ApiError
from athena.memory import line
from athena.routines.store import BLOCKING
from athena.store import Store, readable

if TYPE_CHECKING:
    from athena.app import Daemon

ALONE_LISTED = 100  # things one read answers, at most
#: Before any time there is: every time on record sorts below it.
_NO_END = "9999"
EVER = ("", _NO_END)


@dataclass(frozen=True)
class Done:
    """One thing she did. `what` as words with their code where the daemon wrote them; `personal`, a fact that
    is between her and the person alone (ADR 0119); `about`, the project a fact kept outside any is about;
    `given`, the memories whose words `what` holds; `of`, the schedule or the goal it was done for."""

    id: str
    kind: AloneKind
    at: str
    what: Said | str
    outcome: AloneOutcome
    space_id: str = ""
    why: str = ""
    undo: bool = False
    personal: bool = False
    about: str = ""
    given: tuple[str, ...] = ()
    of: str = ""

    def wire(self) -> AloneItem:
        out: AloneItem = {
            "id": self.id,
            "kind": self.kind,
            "at": self.at,
            "what": self.what if isinstance(self.what, str) else self.what.text,
            "outcome": self.outcome,
        }
        if not isinstance(self.what, str):
            out["what_code"] = self.what.code
        if self.why:
            out["why"] = self.why
        if self.space_id:
            out["space_id"] = self.space_id
        if self.undo:
            out["undo"] = {"space_id": self.space_id or CORE_ITEM, "mem_id": self.id}  # as the route names it
        return out


@dataclass(frozen=True)
class Span:
    """What is asked for: what is before `before`, at most `most` of each source, the newest first; `since`
    leaves out what is older."""

    before: str
    since: str = ""
    most: int = -1

    def of(self, at: str) -> str:
        return f"{at} < ? AND {at} >= ? ORDER BY {at} DESC LIMIT ?"

    @property
    def params(self) -> tuple[Any, ...]:
        return self.before, self.since, self.most


# --- the night's work -------------------------------------------------------------------------------


def _run_words(status: str, code: str, why: str | Phrase, by_word: bool = False) -> tuple[Said, AloneOutcome]:
    if status == "running":
        return said("alone.run.running"), "unknown"
    if status == "review":
        return said("alone.run.review"), "waiting"
    if status == "done":
        return said("alone.run.put_in" if by_word else "alone.run.done"), "ok"
    if code == "runs.declined":
        return said("alone.run.declined"), "nothing"
    if code == "runs.nothing_changed":
        return said("alone.run.nothing"), "nothing"
    if not why:
        return said("alone.run.unsaid"), "failed"
    if status == "stopped":
        return said("alone.run.stopped", why=why), "nothing"
    return said("alone.run.failed", why=why), "failed"


def _runs(store: Store, span: Span) -> list[Done]:
    # a body that is no JSON is asked for nothing, whatever order SQLite takes the conditions in
    ended = "COALESCE(CASE WHEN json_valid(body) THEN json_extract(body, '$.ended') END, started)"
    rows = store.query(
        f"SELECT id, space_id, status, body, {ended} AS at FROM agent_runs"
        f" WHERE night IS NOT NULL AND json_valid(body) AND {span.of(ended)}",
        span.params,
    )

    def read(r: sqlite3.Row) -> Done:
        body = json.loads(r["body"])
        coded = body.get("reason_code")
        code = str(coded.get("code", "")) if isinstance(coded, dict) else ""
        why = coded if code else str(body.get("reason") or "")
        what, outcome = _run_words(r["status"], code, why, bool(body.get("by_word")))
        title, goal = str(body.get("title") or ""), str(body.get("goal") or "")
        return Done(r["id"], "run", r["at"], what, outcome, r["space_id"], title, of=goal)

    return readable("a night's run", rows, read)


# --- the schedules' looks ---------------------------------------------------------------------------


def _in(name: str) -> str:
    return f"json_extract(r.body, '$.{name}')"


#: What a look found that is news: all it kept, for a kind that does not count apart (`standing.since`).
_NEWS = (
    f"COALESCE({_in('new')}, CASE WHEN {_in('start')} THEN 0 ELSE COALESCE({_in('kept')}, 0) END)"
    f" + COALESCE({_in('changed')}, 0)"
)
#: What a look came to, the same for two that are told as one; one that has something to tell stands alone.
_CAME_TO = (
    f"CASE WHEN {_NEWS} > 0 OR COALESCE({_in('cards')}, 0) > 0 OR {_in('start')} THEN r.id"
    f" ELSE r.outcome || ':' || COALESCE({_in('reason')}, '') || ':' || COALESCE({_in('unread')}, 0)"
    f" || ':' || COALESCE({_in('moved')}, 0) END"
)
#: The newest of each stretch of looks that came to the same, and how many there are in it.
_LOOKS = f"""
WITH looks AS (
  SELECT r.id, r.routine_id, r.space_id, t.name, r.started, r.rowid AS n, {_NEWS} AS news,
    COALESCE(r.ended, r.started) AS at, {_CAME_TO} AS came
  FROM routines t JOIN routine_runs r ON r.routine_id = t.id
  WHERE t.kind != 'twin' AND json_valid(r.body) AND {_in("asked")} IS NULL
    AND (r.outcome != 'skipped' OR {_in("reason")} IN ({", ".join(f"'{reason}'" for reason in BLOCKING)}))
), placed AS (
  SELECT id, routine_id, space_id, name, news, at, came IS NOT LAG(came) OVER down AS turned,
    ROW_NUMBER() OVER down AS place, COUNT(*) OVER (PARTITION BY routine_id) AS there
  FROM looks WINDOW down AS (PARTITION BY routine_id ORDER BY started DESC, n DESC)
), one AS (
  SELECT id, routine_id, space_id, name, news, at,
    LEAD(place, 1, there + 1) OVER (PARTITION BY routine_id ORDER BY place) - place AS times
  FROM placed WHERE turned
)
SELECT one.*, r.body FROM one JOIN routine_runs r ON r.id = one.id WHERE """


def _look_words(run: dict[str, Any], news: int) -> tuple[Said, AloneOutcome]:
    if news:
        newest = str(run.get("newest") or "")
        if not newest:
            return said("alone.look.count", n=news), "ok"
        if news == 1:
            return said("alone.look.found", newest=newest), "ok"
        return said("alone.look.found_more", newest=newest, n=news - 1), "ok"
    if run.get("cards"):
        return said("alone.look.cards", n=int(run["cards"])), "ok"
    if run.get("unread"):
        return said("alone.look.unread"), "failed"
    if run.get("moved"):
        return said("alone.look.moved"), "failed"
    if run["outcome"] == "skipped":
        reason = str(run["reason"])
        return said(f"alone.look.{reason}"), "waiting" if reason == "budget_reached" else "failed"
    if run["outcome"] != "ran":
        return said(f"alone.look.{run['outcome']}"), "failed"
    if run.get("start"):
        return said("alone.look.start", n=int(run.get("found", 0))), "ok"
    return said("alone.look.nothing", n=1), "nothing"


def _looks(store: Store, span: Span) -> list[Done]:
    def read(r: sqlite3.Row) -> Done:
        what, outcome = _look_words(json.loads(r["body"]), int(r["news"]))
        if r["times"] > 1:
            if outcome == "nothing":
                what = said("alone.look.nothing", n=r["times"])
            else:
                what = said("alone.look.again", what=what.code, n=r["times"])
        return Done(r["id"], "schedule", r["at"], what, outcome, r["space_id"], r["name"], of=r["routine_id"])

    return readable("a schedule's look", store.query(_LOOKS + span.of("one.at"), span.params), read)


# --- her memory -------------------------------------------------------------------------------------

#: A fact she kept by herself, with no card of the person's. One another computer sent is `by` that device.
_HERS = "m.kind = 'fact' AND m.by = 'athena' AND m.card_id IS NULL"
#: What the fact `m` took the place of when she kept it, while that may still be shown.
_WAS = ", ".join(
    f"(SELECT w.{column} FROM memory_was w WHERE w.now_id = m.id AND w.did = 'made' LIMIT 1) AS {name}"
    for column, name in (("text", "was"), ("id", "was_id"))
)
#: Taking `m` back takes away no more than she did: nothing gave way to it after it stood already, and nobody
#: worded it anew (`Memory.take_back`).
_UNDONE_WHOLE = " AND ".join(
    ["m.edited IS NULL"]
    + [
        f"NOT EXISTS (SELECT 1 FROM {table} w WHERE w.now_id = m.id AND COALESCE(w.did, '') != 'made')"
        for table in ("memory_was", "memory_trash")
    ]
)
_COLUMNS = "m.id, m.space_id, m.text, m.personal, m.about, m.edited"
#: The facts as they stand, through the index of each project's: most rows of the table are exchanges.
_STANDING = (
    f"SELECT {_COLUMNS}, m.created AS at, {_WAS}, {_UNDONE_WHOLE} AS undo FROM"
    " (SELECT id FROM spaces UNION SELECT '' AS id) s CROSS JOIN memory m"
    f" ON m.space_id = s.id AND {_HERS} WHERE "
)
_PAST = (
    f"SELECT {_COLUMNS}, m.created AS at, {_WAS}, 0 AS undo FROM memory_was m"
    f" WHERE {_HERS} AND m.id IN ({memory_past.KEPT}) AND "
)
#: What she ended when the fact in its place stood already: no fact of its own says it. One the person signed
#: for is told apart by its card, which names the fact it was to end.
_ENDED = (
    "SELECT m.id, m.space_id, m.text, m.personal, m.about, m.ended AS at FROM memory_was m"
    " WHERE m.ended_by = 'athena'"
    f" AND COALESCE(m.did, '') != 'made' AND m.id IN ({memory_past.KEPT})"
    " AND NOT EXISTS (SELECT 1 FROM cards c WHERE c.space_id IN (m.space_id, '') AND c.action = 'remember'"
    " AND json_valid(c.args) AND json_extract(c.args, '$.replaces') = m.id) AND "
)


def _kept(r: sqlite3.Row) -> Done:
    fact = line(r["text"])
    if r["edited"]:
        what = said("alone.memory.reworded", fact=fact)
    elif r["was"]:
        what = said("alone.memory.replaced", fact=fact, was=line(r["was"]))
    else:
        what = said("alone.memory.kept", fact=fact)
    undo, personal, about = bool(r["undo"]), bool(r["personal"]), r["about"] or ""
    given = (r["id"], *([r["was_id"]] if r["was_id"] else []))
    return Done(
        r["id"],
        "memory",
        r["at"],
        what,
        "ok",
        r["space_id"],
        undo=undo,
        personal=personal,
        about=about,
        given=given,
    )


def _let_go(r: sqlite3.Row) -> Done:
    what = said("alone.memory.ended", fact=line(r["text"]))
    done_id = f"{r['id']}:ended"  # that she kept it once is an item too
    personal, about = bool(r["personal"]), r["about"] or ""
    return Done(
        done_id,
        "memory",
        r["at"],
        what,
        "ok",
        r["space_id"],
        personal=personal,
        about=about,
        given=(r["id"],),
    )


def _memory(store: Store, span: Span) -> list[Done]:
    out: list[Done] = []
    for sql, at, read in (
        (_STANDING, "m.created", _kept),
        (_PAST, "m.created", _kept),
        (_ENDED, "m.ended", _let_go),
    ):
        out += [read(r) for r in store.query(sql + span.of(at), span.params)]
    return out


# --- what she read and sent -------------------------------------------------------------------------


def _act(r: sqlite3.Row) -> Done:
    outcome: AloneOutcome = r["outcome"]
    summary, target = str(r["summary"]), str(r["target"])
    what: Said | str
    if r["action"] == "page_read":
        site = urlsplit(target).hostname or target
        if outcome == "ok":
            what = said("alone.page.read", title=summary.removeprefix("Read "), site=site)
        else:
            what = said("alone.page.unread", site=site)
    elif r["action"] == "run_merge" and outcome == "ok":
        what = said("alone.act.put_in", what=summary)
    else:
        to = said("alone.act.to", what=summary, target=target) if target else None
        words: str | Phrase = to.code if to is not None else summary
        if outcome == "ok":
            what = to or summary
        elif outcome == "unknown":
            what = said("alone.act.unknown", what=words)
        elif r["reason"]:
            what = said("alone.act.failed", what=words, why=r["reason"])
        else:
            what = to or summary
    return Done(r["id"], "action", r["at"], what, outcome, r["space_id"])


def _acts(store: Store, span: Span) -> list[Done]:
    """Her receipts. One that did not know whether it went, and that one of the same key settled since, is
    left to that one (ADR 0061)."""
    rows = store.query(
        "SELECT r.id, r.space_id, r.at, r.action, r.target, r.summary, r.outcome, r.reason FROM receipts r"
        " WHERE r.actor IN ('athena', 'routine') AND (r.outcome != 'unknown' OR NOT EXISTS (SELECT 1 FROM"
        " receipts x WHERE x.idem_key = r.idem_key AND x.outcome = 'ok' AND x.rowid > r.rowid))"
        # a piece of the night's that went in is told as that night's work
        " AND (r.action != 'run_merge' OR NOT EXISTS (SELECT 1 FROM agent_runs a WHERE a.night IS NOT NULL"
        " AND a.space_id = r.space_id AND json_valid(a.body)"
        " AND json_extract(a.body, '$.card') = r.card_id))"
        f" AND {span.of('r.at')}",
        span.params,
    )
    return [_act(r) for r in rows]


# --- all of it --------------------------------------------------------------------------------------

_SOURCES: tuple[Callable[[Store, Span], Iterable[Done]], ...] = (_runs, _looks, _memory, _acts)


def _read(store: Store, span: Span) -> list[Done]:
    """The newest first; what is of one second stands in an order of its own that never changes."""
    found = [done for source in _SOURCES for done in source(store, span)]
    return sorted(found, key=lambda done: (done.at, done.id), reverse=True)


def between(daemon: Daemon, since: str, before: str) -> list[Done]:
    """Everything she did on her own from `since` on and before `before`, the newest first."""
    return _read(daemon.store, Span(before, since))


def done(
    daemon: Daemon,
    before: str | None = None,
    limit: int = ALONE_LISTED,
    within: tuple[str, str] = EVER,
) -> AloneList:
    """A page of it: what is before `before`, the `at` of the last item of the page before; and `within`, from
    its first moment on and before its second (a day's, `journal.span`). A page never ends inside a second, or
    the rest of it would stand on none: it ends before that second, and where the whole page is of one, it
    holds all of that one."""
    if before is not None:
        when = clock.parse_iso(before)
        if when is None:
            raise ApiError("bad_request", "before is a time, as an item's `at` gives it")
        before = clock.iso(when)
    since, until = within
    limit = max(1, min(limit, ALONE_LISTED))
    found = _read(daemon.store, Span(min(before or _NO_END, until), since, limit + 1))
    if len(found) <= limit:
        return {"items": [one.wire() for one in found], "more": False}
    cut = found[limit].at
    page = [one for one in found[:limit] if one.at > cut]
    if page:
        return {"items": [one.wire() for one in page], "more": True}
    second = _read(daemon.store, Span(f"{cut}~", cut))
    older = _read(daemon.store, Span(cut, since, 1))
    return {"items": [one.wire() for one in second], "more": bool(older)}

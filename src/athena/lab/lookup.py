"""What a design needs to know from the web (ADR NEXT-a): a search, at most three pages read, and one model
call that says what they mean for the design.

Her drafts name what to look up, at most `lab_lookups_max` at a time; the person's own words may ask for it
too, and that one runs at once. What is still to be looked up is kept with the lab, one after another.

**What leaves this computer** is the query alone. The model writes it from the general subject and is told
why; then the daemon takes out the project's name and whatever reads as an address or a number of somebody's,
and drops one of hers that repeats the person's own words. A person's name in it no rule can tell.

**What comes in** is outside words. They are fenced, read by a call that has no tool, and land as drafts of
source `page`, each with the address of a page that was really fetched. What a page says of itself is no
source, and nothing kept changes. Until the person keeps such a point, a call that may search is told its name
alone (`prompts._found_by_name`)."""

from __future__ import annotations

import logging
import re
from collections.abc import Iterable
from typing import TYPE_CHECKING, Any

from athena import web
from athena.codes import Said, said
from athena.contracts import LabRound, LabSource
from athena.engine import Engine, EngineError
from athena.engine.cli import call_limits
from athena.lab import calls, prompts, reading, session, tools
from athena.lab.changes import alive
from athena.lab.desk import Call
from athena.lab.store import Kept

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

FOUND_MAX = 8  # addresses taken from one search, read in turn until enough could be
PAGES_READ = 3
#: So many words in a row as the person wrote them, and a query of hers is their idea, not the subject.
OWN_WORDS_RUN = 5
LOOKED_MAX = 60  # queries remembered, so none is searched for twice
QUERY_WORDS_MIN = 2

_WORD = re.compile(r"\w+")


# --- the query -------------------------------------------------------------------------------------------


def _words(text: str) -> list[str]:
    return [w.casefold() for w in _WORD.findall(text)]


def clean(query: str, name: str) -> str:
    """The query without the project's name and what reads as somebody's address or number; empty when too
    little is left to search for."""
    if name := name.strip().rstrip("…"):
        query = re.sub(rf"(?<!\w){re.escape(name)}(?!\w)", " ", query, flags=re.IGNORECASE)
    out = web.clean_query(query)
    return out if len(_words(out)) >= QUERY_WORDS_MIN else ""


def _repeats(query: str, theirs: Iterable[str]) -> bool:
    """Whether the query holds OWN_WORDS_RUN words in a row as the person wrote them."""
    asked, n = _words(query), OWN_WORDS_RUN
    runs = {tuple(asked[i : i + n]) for i in range(len(asked) - n + 1)}
    for text in theirs:
        said_ = _words(text)
        if any(tuple(said_[i : i + n]) in runs for i in range(len(said_) - n + 1)):
            return True
    return False


def hers(
    kept: Kept, rounds: list[LabRound], name: str, wanted: list[tuple[str, str]], most: int
) -> list[tuple[str, str]]:
    """What she may look up of her own accord, of what a drafts call named."""
    theirs = [kept["sentence"], *(r["said"] for r in rounds if "said" in r)]
    seen = {q.casefold() for q in kept.get("looked", [])}
    seen |= {x["query"].casefold() for x in kept.get("lookups", [])}
    out: list[tuple[str, str]] = []
    for raw, area in wanted:
        query = clean(raw, name)
        if not query or query.casefold() in seen or _repeats(query, theirs):
            log.info("lab: one thing was not looked up, since its words were not for a search")
            continue
        seen.add(query.casefold())
        out.append((query, area))
    return out[:most]


# --- the next one ----------------------------------------------------------------------------------------


def due(daemon: Daemon, space_id: str, kept: Kept) -> dict[str, Any] | None:
    """What is looked up next: what the person asked for first. One of hers only while she drafts ahead, a
    search can be made, and its area still stands."""
    waiting = [x for x in kept.get("lookups", []) if not x.get("failed")]
    asked = next((x for x in waiting if not x["area"]), None)
    if asked is not None or not waiting:
        return asked
    if not daemon.usage.params.on("lab_ahead") or tools.no_search(daemon, space_id) is not None:
        return None
    return next((x for x in waiting if alive(kept["design"]["areas"].get(x["area"]))), None)


def waits(daemon: Daemon, space_id: str, one: dict[str, Any]) -> bool:
    """Whether one of hers waits for room in the plan that thinks or the one that searches."""
    return bool(one["area"]) and (calls.held(daemon, space_id) or tools.searching_waits(daemon, space_id))


def step(daemon: Daemon, space_id: str, call: Call, _told: set[Any]) -> bool:
    now = session.stand(daemon, space_id)
    one = due(daemon, space_id, now.kept)
    if one is None or waits(daemon, space_id, one):
        return False
    if daemon.lab.about(call, one["query"]):
        session.tell(daemon, space_id)
    if (why := tools.no_search(daemon, space_id)) is not None:  # switched off after the person asked
        return _done(daemon, space_id, one, why)
    try:
        why = _look_up(daemon, space_id, call, one)
    except EngineError as e:
        if not daemon.lab.on(space_id, call):
            return False
        return _done(daemon, space_id, one, e)
    if not daemon.lab.on(space_id, call):
        return False
    return _done(daemon, space_id, one, why)


def _look_up(daemon: Daemon, space_id: str, call: Call, one: dict[str, Any]) -> Said | None:
    """Searched, read and drafted from; why nothing came of it, else None."""
    engine = calls.engine_for(daemon, space_id)
    tool = tools.searcher(daemon, engine.id)
    try:
        with call_limits(calls.limits(call)):
            pages = _pages(daemon, space_id, call, engine, one["query"])
    except web.CannotSearch as e:
        if daemon.lab.on(space_id, call):  # else it was stopped, and the search did nothing wrong
            tool.failed(e.said, stands=e.stands)
        return e.said
    tool.worked()
    if not daemon.lab.on(space_id, call):
        return None
    if not pages:
        return said("lab.trouble.nothing", query=one["query"])
    now = session.stand(daemon, space_id)  # as it is after the pages were read
    design, area = now.kept["design"], one["area"]
    if area and not alive(design["areas"].get(area)):
        return said("lab.trouble.lookup")
    texts = [web.fenced(p) for p in pages]
    messages = prompts.pages(now.kept, now.rounds, one["query"], area, texts)
    read: list[LabSource] = [{"url": p["url"], "title": p["title"]} for p in pages]
    got = calls.read(
        daemon, space_id, call, "lookup", messages,
        lambda answer: reading.pages(answer, design, now.basis.rev, read),
    )  # fmt: skip
    if not daemon.lab.on(space_id, call):
        return None
    if not got.usable or not (got.changes or got.reply):
        return said("lab.trouble.lookup")
    rev, undone = now.basis
    reply = "" if area else got.reply  # only what the person asked for is answered
    session.add(
        daemon, space_id, "page", got.changes,
        basis_rev=rev, undone=undone, reply=reply, looked_up=one["query"],
    )  # fmt: skip
    return None


def _pages(daemon: Daemon, space_id: str, call: Call, engine: Engine, query: str) -> list[web.Page]:
    """The pages a search found that could be read, in its order."""
    found = web.search(daemon, engine, query, limit=FOUND_MAX, space_id=space_id, surface="design")
    pages: list[web.Page] = []
    with web.turn(daemon):
        for hit in found:
            if len(pages) == PAGES_READ or not daemon.lab.on(space_id, call):
                break
            page = web.read(daemon, space_id, hit["url"])
            if page is not None and page["text"].strip() and all(p["url"] != page["url"] for p in pages):
                pages.append(page)
    return pages


def _done(daemon: Daemon, space_id: str, one: dict[str, Any], why: Said | EngineError | None) -> bool:
    """It is off the list, and she never searches for it again of her own accord. One the person asked for
    that came to nothing is a trouble, and stays to be tried again (`again`); of hers only the log says."""
    asked = not one["area"]
    with session.noting(daemon, space_id) as kept:
        rows = [x for x in kept.get("lookups", []) if x["id"] != one["id"]]
        if why is not None and asked:
            rows.append({**one, "failed": True})
        kept["lookups"] = rows
        kept["looked"] = [*kept.get("looked", []), one["query"]][-LOOKED_MAX:]
    if why is not None and asked:
        calls.failed(daemon, space_id, "lookup", why)
    elif why is not None:
        log.info("lab: nothing came of looking up %r: %s", one["query"], why)
    return True


def again(kept: Kept, *, retry: bool) -> None:
    """What the person asked for and did not get is tried once more, or forgotten: they moved on."""
    rows = kept.get("lookups", [])
    if retry:
        kept["lookups"] = [{k: v for k, v in x.items() if k != "failed"} for x in rows]
    else:
        kept["lookups"] = [x for x in rows if not x.get("failed")]

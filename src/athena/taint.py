"""Taint-aware remember (ADR 0064): what a turn read from outside decides whether its `remember` writes.

A turn is tainted once an answer that may carry outside words enters its context, whatever the words
say: a page or a tab in her browser, an answer from one of the project's apps (a tool server on this
computer or on a paired device), the project's records or the report parts drawn from them (a routine
writes records from pages and mail), and in a chore's portal turn the chore's page, which is in her
instructions from the start. The door an answer came through decides (`turn.dispatch`), never its
text: an answer from any door but her own memory and the project's own changes taints, unless the
door filed a card instead of answering.

A `remember` in a tainted turn files a card, "Keep this fact? "<fact>" It came from a turn that read
<source>.", and writes nothing; the signed card keeps the fact with `<source>` as its `read` origin
(ADR 0039). A turn that read nothing from outside keeps the fact at once, as before.

A turn's taint lives while the turn runs, under the person's turn id it serves (`turn()`, `serves`):
her own rounds carry that id on their `Source`, and her MCP lease carries it as `Lease.turn_id`, so
both read and raise the same taint.

A `remember` that no running turn of hers asks for (an outside agent's lease, a plain lease an outside
host asked for, a lease that outlived its turn) comes from words Athena cannot see, so it files the
card too: it fails closed, and the card names who asked instead of what was read.
"""

from __future__ import annotations

import threading
from collections.abc import Iterator
from contextlib import contextmanager
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.memory import Source

#: What a turn read, in the words its card names (ADR 0064).
PAGE = "the page on {}"  # a site her browser read, by its host
BROWSER = "her browser"  # her tabs, the project's downloaded files, a browser call's own answer
APP = "an answer from {}"  # one of the project's apps, by the name it was added under
APP_FILE = "a file an app made"  # `app_fetch`: the file's name and id
RECORDS = "this project's records"  # `record_list`, `record_put` and the report parts in a reply
PORTAL = "the page of {}"  # a chore's portal, by its app's name
TOOL = "a tool's answer"  # any other door: it taints all the same (fail closed)
#: Who asked, when no running turn of hers did: what it read is out of Athena's sight (ADR 0064).
AGENT = "an outside agent"  # an agent's lease (ADR 0027): its own reading and other agents' notes
HOST = "an outside host"  # a plain lease, `POST /mcp/lease`
ENDED = "a turn that has ended"  # a turn's lease, called after its turn ended
UNSEEN = frozenset({AGENT, HOST, ENDED})
#: How many sources a card names; the rest are counted.
NAMED = 3


def said(sources: list[str]) -> str:
    """Sources in plain words: "a, b and c", the first NAMED of them, the rest counted."""
    named = sources[:NAMED]
    if len(sources) > NAMED:
        named.append(f"{len(sources) - NAMED} more")
    return named[0] if len(named) == 1 else ", ".join(named[:-1]) + " and " + named[-1]


class Taint:
    """What one turn read from outside, in the order it first read it; clean until it reads something.
    Raised from her rounds and from her MCP lease's calls, so it is shared across threads."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._read: list[str] = []
        self._serves: list[str] = []

    def read(self, source: str) -> None:
        with self._lock:
            if source not in self._read:
                self._read.append(source)

    def said(self) -> str | None:
        """What the turn read, in plain words; None while it read nothing from outside."""
        with self._lock:
            read = list(self._read)
        return said(read) if read else None

    def serves(self, turn_id: str) -> None:
        """Names the person's turn this taint serves: a `Source` or a lease naming that turn reads it."""
        with _LOCK:
            _LIVE[turn_id] = self
        with self._lock:
            self._serves.append(turn_id)


_LOCK = threading.Lock()
_LIVE: dict[str, Taint] = {}


@contextmanager
def turn() -> Iterator[Taint]:
    """One turn's taint, live until the turn ends (or its stream is closed early)."""
    held = Taint()
    try:
        yield held
    finally:
        with _LOCK:
            for turn_id in held._serves:
                if _LIVE.get(turn_id) is held:
                    del _LIVE[turn_id]


def serving(turn_id: str | None) -> Taint | None:
    """The live taint of the person's turn `turn_id`; None when no such turn runs now."""
    if turn_id is None:
        return None
    with _LOCK:
        return _LIVE.get(turn_id)


def raised(source: Source, read: str) -> None:
    """The turn `source` came from read `read`. Nothing for a source that names no turn running now."""
    live = serving(source.turn_id)
    if live is not None:
        live.read(read)


def read_by(source: Source) -> str | None:
    """What the turn `source` came from had read from outside when it asks to keep a fact; None only
    when a turn of hers running now read nothing. A source no running turn serves fails closed: it
    answers who asked (one of UNSEEN), since what that one read is out of sight."""
    live = serving(source.turn_id)
    if live is not None:
        return live.said()
    if source.by == "agent":
        return AGENT
    return HOST if source.turn_id is None else ENDED


def ask(fact: str, read: str) -> str:
    """The card a fact from a tainted turn, or from out of sight, waits on."""
    if read in UNSEEN:
        return f'Keep this fact? "{fact}" It came from {read}, and Athena cannot see what it read.'
    return f'Keep this fact? "{fact}" It came from a turn that read {read}.'


def why(read: str) -> str:
    """Why a fact waits, in the words the model is answered with."""
    if read in UNSEEN:
        return f"it came from {read}, and Athena cannot see what it read"
    return f"this turn read {read}"

"""Taint-aware remember (ADR 0064): what a turn read from outside decides whether its `remember` writes.

A turn is tainted once an answer that may carry outside words enters its context, whatever the words
say: a page or a tab in her browser, an answer from one of the project's apps (a tool server on this
computer or on a paired device), the project's records or the report parts drawn from them (a routine
writes records from pages and mail), and in a turn a connected app asked for, the app's own words. The door an
answer came through decides (`turn.dispatch`), never its text: an answer from any door but her own
memory and the project's own changes taints, unless the door filed a card instead of answering.

A `remember` in a tainted turn files a card, "Keep this fact? "<fact>" It came from a turn that read
<source>.", and writes nothing; the signed card keeps the fact with `<source>` as its `read` origin
(ADR 0039). A turn that read nothing from outside keeps the fact at once, as before.

A turn's taint lives while the turn runs, under the person's turn id it serves (`turn()`, `serves`):
her own rounds carry that id on their `Source`, and her MCP lease carries it as `Lease.turn_id`, so
both read and raise the same taint.

A `remember` that no running turn of hers asks for (an outside agent's lease, a lease that outlived its
turn, or one that names neither) comes from words Athena cannot see, so it files the card too:
it fails closed, and the card names who asked instead of what was read.
"""

from __future__ import annotations

import threading
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.memory import Source

#: What a turn read, in the words its card names (ADR 0064).
PAGE = "the page on {}"  # a site her browser read, by its host
BROWSER = "her browser"  # her tabs, the project's downloaded files, a browser call's own answer
APP = "an answer from {}"  # one of the project's apps, by the name it was added under
APP_FILE = "a file an app made"  # `app_fetch`: the file's name and id
NOTHING = ""  # a door looked at every row it showed, and none of them came from outside
RECORDS = "this project's records"  # `record_list`, `record_put` and the report parts in a reply
#: A record a person the project is shared with wrote (ADR 0066), by their name, when `record_list` shows
#: one: the records' door, which knows each record's origin, names whose words they are.
FOLDERS = "your project folders"  # `all_projects`: what a model said of them after reading them
MEMBER = "words from {}"
ASKED = "what {} asked"  # a connected app's question, by the person's name for it: tainted from the start
TOOL = "a tool's answer"  # any other door: it taints all the same (fail closed)
#: Who asked, when no running turn of hers did: what it read is out of Athena's sight (ADR 0064).
AGENT = "an outside agent"  # an agent's lease (ADR 0027): its own reading and other agents' notes
HOST = "an outside host"  # a lease that names no turn and no agent: none is minted so, and it fails closed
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


#: Who asks for the call running now, set by the one door every call goes through (`turn.dispatch`).
_ASKING: ContextVar[Source | None] = ContextVar("athena_asking", default=None)


@contextmanager
def asking(source: Source) -> Iterator[None]:
    """One call `source` asks for: a card filed meanwhile is told apart by what its turn had read."""
    token = _ASKING.set(source)
    try:
        yield
    finally:
        _ASKING.reset(token)


def clean() -> bool:
    """Whether a card filed now is worded by a turn of hers that read nothing from outside. False when
    no turn's call is running: whose words it holds is not known."""
    source = _ASKING.get()
    return source is not None and read_by(source) is None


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


@dataclass(frozen=True)
class Fence:
    """What one place that fences outside text is to a turn that can remember (ADR 0064). `reads`:
    the source such a turn names on its card once it read it; None when no such turn reads it."""

    reads: str | None
    why: str


_DOOR = "an answer through turn.dispatch, which taints the turn it enters"
THE_PAGE = Fence(PAGE, f"her browser's answer: {_DOOR}")
AN_APP = Fence(APP, f"a project's app (on this computer or a paired device): {_DOOR}")
THE_RECORDS = Fence(RECORDS, f"record_list and the report parts in her reply: {_DOOR}")
AN_APPS_ASK = Fence(
    ASKED, "a connected app's own words, in an ask it caused: that turn is tainted from the start"
)
A_TWIN = Fence(
    None, "a twin's own model call (a draft, its goals, its voice, its setup): it offers no remember"
)
A_ROUTINE = Fence(
    None, "a routine's extract call: it offers no tools; what it keeps becomes records (THE_RECORDS)"
)
AN_OUTSIDE_LEASE = Fence(
    None, "read only through an outside agent's or host's lease, whose remember is a card from the start"
)
AN_OUTCOME = Fence(
    None, "a signed card's outcome: shown to the person, and read by an agent through card_status"
)
A_FOLDER = Fence(
    None, "a folder's onboarding call: it offers no tools; its answer is a roadmap the person reads and signs"
)
A_REFILL = Fence(
    None,
    "the call that writes further goals: it offers no tools; its answer is titles and done-whens held to "
    "rules, on a roadmap where the person agreed to them",
)
A_GROWTH = Fence(
    None, "a growing project's plan call: it offers no tools; its answer is a plan the person reads and signs"
)
AN_IDEA = Fence(
    None, "a person's own words about software they want: the call offers no tools; its answer is questions"
)
A_KEPT_NEED = Fence(
    None, "a kept need's roadmap call: it offers no tools; its answer is a roadmap the person steers"
)
A_PAGE = Fence(
    None,
    "the talk a page is written from: the call offers no tools; its answer is code that runs in a closed "
    "frame and names only what was signed",
)
A_SENTENCE = Fence(
    None,
    "a project's own records, given to the call that reads one sentence or carries an entry on: it offers no "
    "tools; its answer is changes checked one by one, all undoable",
)
AN_OVERVIEW = Fence(
    None, "an overview's listings call: it offers no tools; a row is kept only where its page writes it"
)
A_FOLDER_LOOKED_AT = Fence(
    None, "a folder's one reading: it offers no tools; its answer is two sentences the person reads"
)
THE_FOLDERS = Fence(FOLDERS, "all_projects: how the projects she looks after stand")
THE_FENCE = Fence(None, "the fence itself, or a reader looking for one: it fences no new text")
THE_CARDS = Fence(
    None,
    "card titles in a chat turn's instructions: only a card filed by a turn that had read nothing from "
    "outside is listed by its title; any other by the kind of action, in Athena's words (told.py)",
)
A_LAYER = Fence(
    None, "a public page read for a checklist line's layer: its call offers no tools; its answer is options"
)
A_DESIGN = Fence(
    None, "a lab's design call: it offers no tools; its answer is changes checked one by one, all undoable"
)
A_FILE = Fence(
    None,
    "a file the person brought, given to a step's own call: it offers no tools; its answer is checked part "
    "by part and each keeps the place it came from",
)
A_LOOKUP = Fence(
    None,
    "public pages a design's look-up read: the call offers no tools and may name no search; its answer is "
    "draft points alone, told by name to a call that may search until the person keeps them",
)

A_READING = Fence(
    None,
    "a reading of a project: its call offers no tools; its answer is checked part by part, shown to the "
    "person, and read by no turn",
)
A_PAGE = Fence(
    None,
    "the page of a day in her journal: its call offers no tools; the page is shown to the person, and read "
    "by no turn",
)

A_SEAT = Fence(
    None,
    "another model's words in an answer to a build-up's question: the call that reads it offers no tools; "
    "its answer is one of the question's own options",
)
A_TOOL_BESIDE = Fence(
    None,
    "the decisions kept in the tool a design is built with (ADR 0204): the calls offer no tools; an answer "
    "is which points say the same, or changes checked one by one, all undoable",
)
A_SEAT_IN_THE_LAB = Fence(
    None,
    "another model's words the person sent as their answer to a lab's question: the call offers no tools; "
    "its answer is changes checked one by one, all undoable, and at most one query, cleaned like any other",
)

AN_ORDER = Fence(
    None,
    "a paired computer's words for a contained coding agent (ADR 0193): no turn reads them, only "
    "the agent they are handed to",
)

A_RUN = Fence(
    None,
    "a run's second reader and the agent that mends (ADR 0190): no turn reads them; the reader has no "
    "tools and answers one of three verdicts, and the agent works in the run's own copy as the first one did",
)

A_SWARM = Fence(
    None,
    "a swarm's own calls (ADR 0195): they offer no tools; a plan comes back checked and waits for the "
    "signature, a review is one of three verdicts, and what an agent changed or claimed is only read",
)

#: Every place in `src/athena` that fences outside text, by module and qualified name (the module alone
#: for its own lines), and what a turn that can remember makes of it (ADR 0064). The fence is the code's
#: own mark of untrusted input: `tests/test_taint_fences.py` finds every one and fails on one not here.
FENCES: dict[str, Fence] = {
    "athena.agents.notes.fenced": AN_OUTSIDE_LEASE,  # agent notes, read by agents (note_list)
    "athena.agents.tools.call": AN_OUTSIDE_LEASE,
    "athena.agents.tools.card_status": AN_OUTSIDE_LEASE,
    "athena.apps.tools._fence": AN_APP,
    "athena.apps.tools.act": AN_APP,
    "athena.apps.tools.run_unattended": AN_OUTSIDE_LEASE,  # an agent's unattended call
    "athena.browser.actions._fence": THE_PAGE,
    "athena.browser.actions.act": THE_PAGE,
    "athena.browser.actions.execute": AN_OUTCOME,
    "athena.buildup.adopt._messages": A_FOLDER,  # LIFECYCLE.md, 6: a folder she is pointed at
    "athena.buildup.idea.by_engine": AN_IDEA,  # ADR 0104: an idea that has no folder yet
    "athena.buildup.reading.about_project": A_GROWTH,  # the records and facts of a project being grown
    "athena.openwork.refill._messages": A_REFILL,  # ADR 0216: further goals, when few are left
    "athena.openwork.first._messages": A_FOLDER,  # its goals, drafted from the answers and the folder
    "athena.connectors._fence._markers": THE_FENCE,
    "athena.connectors._fence.wrap_untrusted": THE_FENCE,
    "athena.connectors.service.fenced": A_TWIN,  # mail and Notion: only a twin reads a connector
    "athena.connectors.service.Service._attempt": A_TWIN,
    "athena.engine.scripted._samples": THE_FENCE,
    "athena.engine.scripted._twin_json": THE_FENCE,
    "athena.buildup.session._words": A_SEAT,
    "athena.consult.run": THE_FENCE,
    "athena.consult.run._line": THE_FENCE,
    "athena.consult.run.fenced": A_SEAT,
    "athena.intake.reading.told": A_FILE,
    "athena.lab.lookup._look_up": A_LOOKUP,
    "athena.pages.write.told": A_PAGE,
    "athena.pages.change._Sentence._prompt": A_SENTENCE,
    "athena.pages.carry._prompt": A_SENTENCE,
    "athena.pages.write.scene": A_PAGE,
    "athena.pages.write.theme": A_PAGE,
    "athena.lab.prompts._user": A_DESIGN,  # a design's points, where a page's words may stand
    "athena.lab.prompts.scenes": A_DESIGN,
    "athena.lab.prompts.beside": A_TOOL_BESIDE,
    "athena.lab.prompts.reach": A_DESIGN,
    "athena.lab.prompts._there": A_TOOL_BESIDE,
    "athena.lab.think.say": A_SEAT_IN_THE_LAB,
    "athena.many.ask.material": A_FOLDER_LOOKED_AT,  # ADR 0189
    "athena.partner.looks._all": THE_FOLDERS,
    "athena.mcp_views.as_text": AN_OUTSIDE_LEASE,  # the views an outside host reads
    "athena.mcp_views.own_text": AN_OUTSIDE_LEASE,
    "athena.needs.detail._pages_text": A_LAYER,  # COMPOSITION.md 4: the suppliers a search found
    "athena.needs.overview._rows": AN_OVERVIEW,  # COMPOSITION.md 7: similar listings, read
    "athena.openwork.draft._messages": A_KEPT_NEED,  # LIFECYCLE.md, 6: a need kept as open-ended
    "athena.portfolio.journal._told": A_PAGE,  # ADR 0197
    "athena.portfolio.reader._by_engine": A_READING,  # ADR 0197
    "athena.records.actions._fence": THE_RECORDS,
    "athena.records.actions._list": THE_RECORDS,
    "athena.records.actions._tell": THE_RECORDS,
    "athena.report.chat._said": THE_RECORDS,
    "athena.routines.fetch.run": A_ROUTINE,
    "athena.routines.inbox._context": A_TWIN,  # a creator's message, handed to a twin's draft
    "athena.routines.inbox._Pass.look": A_ROUTINE,
    "athena.routines.inbox.run": A_ROUTINE,
    "athena.routines.pages.fenced": A_ROUTINE,
    "athena.routines.stats.run": A_ROUTINE,
    "athena.routines.watch.run": A_ROUTINE,
    "athena.runs.brief.brief": A_RUN,
    "athena.runs.brief.sent_back": A_RUN,
    "athena.runs.reading.of_run": A_RUN,
    "athena.runs.reading.of_several": A_RUN,
    "athena.runs.together.brief_last": A_RUN,
    "athena.runs.together.parts": A_RUN,
    "athena.swarm.helping.fenced": AN_ORDER,
    "athena.swarm.helping.Help._order": AN_ORDER,
    "athena.swarm.claims.review": A_SWARM,
    "athena.swarm.claims.tell": A_SWARM,
    "athena.swarm.judge.asked": A_SWARM,
    "athena.swarm.judge.rank": A_SWARM,
    "athena.swarm.judge.review": A_SWARM,
    "athena.swarm.plan.by_engine": A_SWARM,
    "athena.swarm.questions.by_engine": A_SWARM,
    "athena.swarm.replan.ask": A_SWARM,
    "athena.told.cards": THE_CARDS,
    "athena.turn._asked_by_app": AN_APPS_ASK,
    "athena.twins.missions._answer": A_TWIN,
    "athena.twins.panels._mail_message": A_TWIN,
    "athena.twins.preview.preview": A_TWIN,
    "athena.twins.rehearse._twin_turn": A_TWIN,
    "athena.twins.setup.TwinDesign._slips": A_TWIN,  # the setup turn is a design turn: no remember
    "athena.twins.threads.goals": A_TWIN,
    "athena.twins.voice.compile_voice": A_TWIN,
    "athena.twins.web.prompt": A_TWIN,
    "athena.web.fenced": A_LAYER,
}

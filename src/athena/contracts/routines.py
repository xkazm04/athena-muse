"""Group `automation`: routines, their runs, and the time the daemon was asleep."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase
from athena.contracts.twins import ChannelKind

CADENCE_MIN_S = 900  # a routine runs at most every 15 minutes
ROUTINE_CEILING_CENTS = 25  # a run's default spend ceiling, in US cents (est.)
RUNS_KEPT = 50  # runs kept per routine
PASTE_MAX = 4000  # one pasted message of the person's, for the voice
ASLEEP_MIN_S = 300  # a gap longer than this, beyond what was waited for, is sleep (ADR 0051)
ASLEEP_SHOWN_S = 86400  # a routine says what it missed while asleep for a day after waking
ASLEEP_KEPT = 50  # the asleep spans kept; the oldest go
ASLEEP_LISTED = 10  # the spans the daemon's status lists, newest first
#: Why the daemon could not run its checks (ADR 0051): the computer slept (the wall clock jumped against
#: the steady clock, or a wait took far longer than asked), or the daemon was not running at all.
AsleepWhy = Literal["slept", "stopped"]

# Routines (business Phase 2): the daemon's only background host.
RoutineKind = Literal["watch", "inbox", "stats", "outreach", "twin", "fetch"]
RoutineState = Literal["on", "paused"]
#: ran = did its work; partial = stopped at its ceiling or a missing page, with what it covered;
#: skipped = not admitted (see SkipReason); failed = an error, said in plain words.
RunOutcome = Literal["ran", "partial", "skipped", "failed"]
SkipReason = Literal[
    "running",
    "live_turn",
    "paused",
    "no_browser",
    "signed_out",
    "no_engine",
    "no_twin",
    "no_channel",  # the twin is there, but speaks on none of the channels this needs
    "nothing_to_do",
    "plan_low",
    "budget_reached",
]


# --- routines (business Phase 2) -----------------------------------------------------------------


class RoutineRun(TypedDict):
    id: str  # `run_...`
    routine_id: str
    started: str
    outcome: RunOutcome
    found: int  # items the run read (tracks, threads, readings), of `of` available when known
    kept: int  # records it kept
    cards: int  # cards it filed
    ended: NotRequired[str]
    reason: NotRequired[SkipReason]  # a skip's named reason
    note: NotRequired[str]  # plain words: what it covered, why it stopped
    note_code: NotRequired[Phrase]
    of: NotRequired[int]  # how many were there to read (the denominator), when known
    spent_usd: NotRequired[float]  # est.; omitted when the engine gives no price


class RoutineAsleep(TypedDict):
    """What a routine missed while the daemon was asleep (ADR 0051): the runs its cadence would have
    started in the span. One run caught up after waking, never more (no back-fill)."""

    since: str
    until: str
    why: AsleepWhy
    missed: int  # >= 1


class AsleepSpan(TypedDict):
    """A span the daemon could not run its checks in (ADR 0051), recorded when it woke."""

    id: str  # `slp_...`
    since: str  # the last moment it was known awake
    until: str  # when it woke
    why: AsleepWhy
    missed: int  # runs its routines missed in it, all together; each caught up once
    routines: int  # how many routines missed one or more
    line: str  # plain words: "Asleep from ... to ... UTC (the computer slept); 9 routine runs missed ..."


class DaemonStatus(TypedDict):
    """GET /status (ADR 0051): whether the daemon's checks ran, and when they could not."""

    asleep: list[AsleepSpan]  # newest first, at most ASLEEP_LISTED
    started: NotRequired[str]  # when its routine host last started; omitted when it never ran here
    alive_at: NotRequired[str]  # the host's last heartbeat (after every wait, and when it stops)


class Routine(TypedDict):
    id: str  # `rtn_...`; `twin:<twin_id>` routines are a twin's missions
    space_id: str
    kind: RoutineKind
    name: str  # plain words: "Watch followed creators"
    cadence_s: int
    ceiling_usd: float
    state: RoutineState
    can_wait: bool  # held while a plan is low or a budget is reached (ADR 0072); never a twin's
    last_run: NotRequired[RoutineRun]
    last_success: NotRequired[RoutineRun]  # the newest run that ran whole (`ran`); omitted when none did
    next_at: NotRequired[str]  # omitted while paused
    url: NotRequired[str]  # the page it reads (an inbox, an analytics page); watch reads each creator's
    ask: NotRequired[str]  # a `fetch` only: what it keeps from the page
    at: NotRequired[str]  # a `fetch` set for one time of day only: HH:MM on this computer's clock
    #: a `fetch` whose site the project does not trust, so it reads nothing: `waiting` on the signature
    #: of `trust_card`, or `missing` (declined, or the trust is gone). Omitted once the site is trusted.
    trust: NotRequired[Literal["waiting", "missing"]]
    trust_card: NotRequired[str]  # its `site_trust` card, while waiting
    #: ADR 0051: the latest span the daemon slept through in which it missed runs, for a day after waking.
    asleep: NotRequired[RoutineAsleep]


class RoutineList(TypedDict):
    """`GET /spaces/{id}/routines`: one project's. `GET /routines`: those of every project."""

    routines: list[Routine]


class RunList(TypedDict):
    runs: list[RoutineRun]


class RoutineBody(TypedDict):
    state: NotRequired[RoutineState]
    can_wait: NotRequired[bool]
    cadence_s: NotRequired[int]
    url: NotRequired[str]


class PasteBody(TypedDict):
    """A message the person wrote, pasted for the voice (a new mailbox has no sent mail)."""

    text: str
    channel: NotRequired[ChannelKind]  # ADR 0111: omitted, it is for the voice of the twin as a whole


class ImportBody(TypedDict):
    """POST /twins/{id}/import: a chat the person exported from WhatsApp (its .txt, <= IMPORT_MAX), and
    which of its names is theirs (ADR 0097). Without `me`, nothing is kept: the answer names who is in
    it, so the person can say which one they are."""

    text: str
    me: NotRequired[str]


class ChatImport(TypedDict):
    """What an import read: who is in the chat and how many messages; `chat` (its id, for a mission's
    `thread`) and `samples` (the person's own messages kept for the voice) once it is kept."""

    names: list[str]
    messages: int
    chat: NotRequired[str]
    samples: NotRequired[int]

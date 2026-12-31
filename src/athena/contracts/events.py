"""Group `platform`: the one event stream both windows follow, which names a shape of nearly every part."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase, Region, StoredKind
from athena.contracts.consult import ConsultState
from athena.contracts.engines import EngineStatus, LiveStatus, VoiceNote, VoiceStatus
from athena.contracts.pages import PageState
from athena.contracts.partner import NudgePart
from athena.contracts.reach import Site, WheelNote
from athena.contracts.routines import AsleepSpan, Routine
from athena.contracts.settings import LocaleView, Look, Person
from athena.contracts.trust import Card, Receipt, UsageNotice

AppEventType = Literal[
    "card_filed",
    "card_resolved",
    "space_changed",
    "active_space",
    "engine",
    "turn_done",
    "settings",
    "wheel",
    "site",
    "report",
    "routine",
    "app",
    "records_changed",
    "woke",
    # ADR 0084
    "twin_changed",
    "receipt_filed",
    "spend_changed",
    "memory_changed",
    "resync",
    # ADR 0069 (voice) and ADR 0068 (connected apps)
    "voice",
    "voice_session",
    "links",
    "usage",
    "trial",  # the free trial
    "friends",  # ADR 0118
    "lab_changed",  # ADR 0101 (Think lab)
    "buildup_changed",  # ADR 0104
    "standing_changed",  # ADR 0103
    "partner",  # ADR 0119: she said something outside a turn
    # a page of her own (wave 1)
    "page_changed",
    "fill_changed",
    "consult_changed",
    "journal_changed",  # ADR 0197
    # ADR 0192
    "athenas_changed",
    "making_changed",
    "both_changed",  # ADR 0206
    "renewal",  # ADR 0212
    "keys",  # ADR NEXT-uk
]


class FindsNotice(TypedDict):
    """One run of a schedule that found something new or saw a figure change: told once, by the run."""

    space_id: str
    name: str  # the schedule's, as the person named it
    n: int  # new finds and changes together, >= 1
    words: str  # plain words, never the page's own
    words_code: NotRequired[Phrase]


class AppEvent(TypedDict):
    """One SSE message on `/events`. Payload keys by type:
    card_filed / card_resolved: `card`; space_changed: `space_id` (and `erased: true` on erase);
    active_space: `space_id`; engine: `status`; turn_done: `space_id`, `turn_id`; settings: `look`;
    wheel: `wheel`; site: `space_id`, `site` (a look at one of the project's sites changed what it found);
    report: `space_id` (Athena arranged that project's report again);
    routine: `space_id`, `routine` (a routine ran, skipped or changed), and `finds` when that run found
    something to tell the person;
    woke: `asleep` (the daemon woke from a span it could not run in, ADR 0051: what it missed and what it
    checked again; each routine that missed runs is sent again as `routine`);
    records_changed: `space_id`, `kinds`, `revisions` (revisions were appended to that project's records:
    once per put, or once per project at the end of a batch such as a routine's run; or, once, the
    revisions of a source the person forgot were removed, ADR 0045).
    ADR 0050: `records_changed` and `report` also carry `region` and `region_rev`, the project's revision
    after the change; a window refuses one older than the revision it drew last (`regions.late`).
    ADR 0084: twin_changed: `twin_id`; receipt_filed: `space_id`, `receipt`; spend_changed: `space_id`
    (a project's spend or limits), or none (the cap over every project); memory_changed: `space_id`
    (the person changed what that project remembers);
    resync: none (this window missed events: read what it shows again).
    Each message carries an SSE `id`; a window that reconnects sends the last one it had
    (`Last-Event-ID`, or `?last_event_id=`) and hears what it missed, or `resync` when that is gone.
    voice: `voice` (a side's engine, state or download changed), or `live` (ADR 0112: a part of the
    window's own hearing and speaking did); voice_session: `session` (see VoiceNote);
    links: nothing more (a connected app was added, signed, used for the first time or revoked: read again).
    trial: nothing more (an invitation was taken, what is left moved, or it ended: read `/trial` again).
    friends: nothing more (a friend's Athena came or went: read `/people/friends` again).
    lab_changed: `space_id`, `lab_rev` (a design moved, or what Athena is on in it did: read it again unless
    the revision drawn is newer; one that only changed what she is on carries the same revision).
    buildup_changed: `buildup_id` (its first goals were drafted, or could not be: read it again);
    `waits` when its paper is written and waits for the signature.
    standing_changed: nothing more (the computer is kept awake or let go, went on or off mains, or the person
    answered whether it may be: read `/standing` again).
    athenas_changed: nothing more (one came, went, or has her films now: read `/athenas` again).
    both_changed: `space_id` when it is about one project (where its copy on another computer stands, or who
    is in charge: read `/spaces/{id}/both` again), none when an offer came or went (read `/both/offers`
    again).
    renewal: nothing more (where an update of Athena herself stands: read `/renewal` again).
    making_changed: `space_id`, `making_rev` (read that making again unless the revision drawn is newer).
    partner: `space_id` (always core), `turn_id`, and `nudge` when it is one to tell the person of: she said
    something first, or a task handed over to a project ended.
    page_changed: `space_id`, `page_state`, and `page_n` when a version came into use (what she is doing on
    the project's page moved, or what stands on it did: read `/spaces/{id}/page` again).
    fill_changed: `space_id`, `fill_state` (what is being put into the page moved: read it again).
    consult_changed: `consult_id`, `consult_state` (one of those asked answered, failed or was stopped, or the
    person took or left what it offered: read it again).
    journal_changed: nothing more (a page of her journal was written or taken away, or is shown no more or
    again because something it was made of was forgotten or put back: read `/journal` again).
    keys: nothing more (a key was saved or removed, or Athena asked for one: read `/keys` again).
    """

    type: AppEventType
    notice: NotRequired[UsageNotice]  # usage: the readings changed, and what to tell the person, if anything
    card: NotRequired[Card]
    space_id: NotRequired[str]
    erased: NotRequired[bool]
    status: NotRequired[EngineStatus]
    turn_id: NotRequired[str]
    nudge: NotRequired[NudgePart]  # partner
    look: NotRequired[Look]
    locale: NotRequired[LocaleView]  # on `settings`, beside `look` (ADR 0082)
    person: NotRequired[Person]  # on `settings` (ADR 0110)
    wheel: NotRequired[WheelNote]
    routine: NotRequired[Routine]
    #: routine: what that run found, when there is something to tell the person
    finds: NotRequired[FindsNotice]
    site: NotRequired[Site]
    kinds: NotRequired[list[StoredKind]]  # records_changed: the kinds written
    #: records_changed: how many revisions were appended, or how many a forgotten source's removal took
    #: (ADR 0045)
    revisions: NotRequired[int]
    region: NotRequired[Region]
    region_rev: NotRequired[int]
    asleep: NotRequired[AsleepSpan]  # woke: the span the daemon could not run its checks in (ADR 0051)
    twin_id: NotRequired[str]  # ADR 0084
    receipt: NotRequired[Receipt]
    voice: NotRequired[VoiceStatus]  # ADR 0069
    live: NotRequired[LiveStatus]  # ADR 0112: on `voice`
    session: NotRequired[VoiceNote]  # voice_session: one session's moment
    lab_rev: NotRequired[int]  # lab_changed
    making_rev: NotRequired[int]  # making_changed
    buildup_id: NotRequired[str]  # buildup_changed
    waits: NotRequired[bool]  # buildup_changed
    page_state: NotRequired[PageState]  # page_changed
    page_n: NotRequired[int]  # page_changed: the version now in use
    fill_state: NotRequired[Literal["running", "done", "stopped", "undone"]]  # fill_changed
    consult_id: NotRequired[str]  # consult_changed
    consult_state: NotRequired[ConsultState]

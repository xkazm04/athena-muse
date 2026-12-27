"""Group `conversation`: a chat turn and its stream, a turn's stored parts, and how a need lives."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import NeedLife, Phrase, Region
from athena.contracts.character import Character
from athena.contracts.chores import Ask, Coverage, SketchOp
from athena.contracts.partner import (
    BeginEvent,
    BeginPart,
    Focus,
    FocusEvent,
    HandedPart,
    NudgePart,
    OpeningPart,
)
from athena.contracts.projects import SpaceSummary
from athena.contracts.records import BlockKind, ItemDetailKind, PartVariant, PictureRef, ShownBlocks
from athena.contracts.stream import (
    CardEvent,
    DoneEvent,
    ErrorEvent,
    StartEvent,
    TextEvent,
    ToolEvent,
    TurnStamp,
)
from athena.contracts.trust import ActionClass, ActionName, MemoryBy, MemoryKind, RecallHow

RECALL_EXCLUDE_MAX = 50  # memories one turn may leave out of her instructions (ADR 0048)
TOOL_ROUNDS_MAX = 6  # model calls per turn
SELECTION_MAX = 24  # references one composer selection keeps (ADR 0050)
SELECTION_REF_MAX = 120  # characters of one selected reference
#: `app` = a connected app asked it (a link, spark llm-tooling-wiring): never the person's words.
Role = Literal["person", "athena", "app"]


class ComposerDraft(TypedDict):
    """GET /spaces/{id}/draft (ADR 0050): what the person is writing to Athena in this project and what
    they have selected, kept by the daemon so switching projects never loses or mixes a draft. Empty
    words and selection, without `updated`, when nothing is kept."""

    space_id: str
    text: str  # at most TEXT_MAX
    selection: list[str]  # references the window made (a record, a block, a card), at most SELECTION_MAX
    updated: NotRequired[str]


class ComposerDraftBody(TypedDict):
    """POST /spaces/{id}/draft: replaces what it names and keeps what it leaves out. No words and nothing
    selected clears the draft."""

    text: NotRequired[str]
    selection: NotRequired[list[str]]


# Every stored part carries `at_ms` (ADR 0024): milliseconds from the turn's start to the part's first
# event, timed by the daemon. Omitted on parts stored before moments were kept.


class TextPart(TypedDict):
    """A run of her words between two other parts of the turn."""

    kind: Literal["text"]
    text: str
    at_ms: NotRequired[int]


#: A tool line of the turn, as it streamed: the action, its label (the dispatch's own words for what
#: happened, or what a filed card asks) and its class. `class` is a Python keyword, hence this form.
ToolPart = TypedDict(
    "ToolPart",
    {
        "kind": Literal["tool"],
        "name": ActionName,
        "label": str,
        "class": ActionClass,
        "at_ms": NotRequired[int],
    },
)


class CardPart(TypedDict):
    """A card the turn filed, by id; the card itself (and its outcome) comes from the gate."""

    kind: Literal["card"]
    card_id: str
    at_ms: NotRequired[int]


class BlocksPart(TypedDict):
    """Report parts she showed in the reply (ADR 0022), with the figures computed when she showed them."""

    kind: Literal["blocks"]
    shown: ShownBlocks
    at_ms: NotRequired[int]


class RecalledItem(TypedDict):
    """A memory that went into her instructions for one turn (ADR 0048): its id (what `exclude`
    takes), its line, its kind, the space it is kept in ("" for core), who wrote it, and how it came in."""

    id: str
    line: str
    kind: MemoryKind
    space_id: str
    how: RecallHow
    by: NotRequired[MemoryBy]  # omitted when unknown (a row stored before it was kept)


class RecalledPart(TypedDict):
    """The memories her instructions held for this turn (ADR 0048), kept as they were then."""

    kind: Literal["recalled"]
    items: list[RecalledItem]
    at_ms: NotRequired[int]


class ShapePart(TypedDict):
    """A need's turn: what would shape the answer, as the `shape` event carried it."""

    kind: Literal["shape"]
    asks: list[ShapeAsk]
    at_ms: NotRequired[int]


class OfferPart(TypedDict):
    """A need's turn: the offer to keep it, as the `offer` event carried it."""

    kind: Literal["offer"]
    life: NeedLife
    why: str
    why_code: NotRequired[Phrase]
    at_ms: NotRequired[int]


class OutlinePart(TypedDict):
    """Kept with a need's turn: the outline as it was sent, and the slots that were not filled."""

    kind: Literal["outline"]
    slots: list[OutlineSlot]
    failed: NotRequired[list[str]]  # the ids of the slots whose parts were not built
    mode: NotRequired[OutlineMode]  # COMPOSITION.md 1; omitted: answer
    at_ms: NotRequired[int]


#: One part of a settled Athena turn, in the order the stream delivered it.
TurnPart = (
    TextPart
    | ToolPart
    | CardPart
    | BlocksPart
    | RecalledPart
    | ShapePart
    | OfferPart
    | OutlinePart
    | BeginPart
    | OpeningPart
    | NudgePart
    | HandedPart
)


class Turn(TypedDict):
    id: str
    space_id: str
    role: Role
    text: str
    created: str
    cost_usd: NotRequired[float]
    card_id: NotRequired[str]
    #: An Athena turn's parts in emitted order. Omitted on a person's turn and on turns stored before
    #: parts were kept, which show as `text` and `card_id` alone.
    parts: NotRequired[list[TurnPart]]
    #: ADR 0024: how long an Athena turn took, from its start to the moment it was stored (the daemon's
    #: steady clock). Omitted on a person's turn and on turns stored before it was kept.
    duration_ms: NotRequired[int]
    #: ADR 0024: the engine stopped this Athena turn, in plain words; its parts are what streamed first.
    #: Omitted on a turn that finished.
    stopped: NotRequired[str]
    #: The code of those words, when they are one of the daemon's own sentences (`engines.stopped`: the
    #: person pressed Stop, ADR NEXT-p).
    stopped_code: NotRequired[Phrase]
    #: The connected app that asked, by the person's name for it: on its question (role `app`) and on her
    #: answer to it. Omitted on every other turn.
    app: NotRequired[str]
    #: The question an Athena turn answers, by that turn's id: two turns may run in one project at once, so
    #: where a reply stands says nothing about what it answers. Omitted on a person's turn, on words she
    #: said first, and on turns stored before it was kept.
    answers: NotRequired[str]
    #: What the exchange was about, on both of its turns, in the conversation outside any project only.
    #: Omitted when she was not sure, which keeps it between her and the person.
    focus: NotRequired[Focus]


class OpeningAnswer(TypedDict):
    """POST /partner/opening, when the person comes to Home: the day's opening as a turn of hers; `turn`
    is omitted when it was said today already or she does not speak first (check-ins off)."""

    turn: NotRequired[Turn]


class TurnList(TypedDict):
    turns: list[Turn]


class BlocksEvent(TurnStamp):
    """Chat turns only (ADR 0022): report parts she chose to show, in place among her words. `region_rev`
    is the project's revision their figures were counted at (ADR 0050): never refused, since they
    belong to their turn, but older than the records once the window has drawn a newer revision."""

    type: Literal["blocks"]
    shown: ShownBlocks
    region: Region  # always "records"
    region_rev: int


class RecalledEvent(TurnStamp):
    """Chat turns only (ADR 0048): the memories that went into her instructions, before her reply
    streams. Sent when there is at least one."""

    type: Literal["recalled"]
    items: list[RecalledItem]


class SpokenEvent(TurnStamp):
    """Chat turns the person asked only, while speaking is on (voicelines): her spoken line, her own words
    for the ear, shorter and more direct than her text, which stays whole on screen. Sent once, before
    `done`, when she wrote one; without it a window reads her text as before. Never holds a draft, a
    quote, code, an address or anything like a key (`spoken.clean`); at most SPOKEN_MAX characters."""

    type: Literal["spoken"]
    line: str


class RunBody(TypedDict):
    """POST /run: one chat turn. `exclude` names memories to leave out of this turn only ("not this
    one"): they are not in her instructions, and her recall tool does not find them in this turn."""

    text: str
    space_id: NotRequired[str]  # core when omitted
    #: A once-need's shaping asks, answered: ask id to option id (LIFECYCLE.md, 2).
    answers: NotRequired[dict[str, str]]
    exclude: NotRequired[list[str]]  # memory ids, at most RECALL_EXCLUDE_MAX


class TurnStopped(TypedDict):
    """POST /turns/{id}/stop: Stop on a chat turn. A turn whose window left runs to its end and is kept
    (ADR NEXT-f, needs.md); Stop ends it where it stands. `stopped` is False when it had ended already."""

    turn_id: str
    stopped: bool


class SketchEvent(TurnStamp):
    """Stage turns only: the sketch changes this reply made, in order."""

    type: Literal["sketch"]
    ops: list[SketchOp]


class AskEvent(TurnStamp):
    type: Literal["ask"]
    ask: Ask


class CoverageEvent(TurnStamp):
    type: Literal["coverage"]
    coverage: Coverage
    agreed: bool


# --- how a need lives (docs/concepts/next-gen-ui/LIFECYCLE.md) -----------------------------------------


class NeedBody(TypedDict):
    """POST /needs: the first words of a need. It is talked to through POST /run with its space id."""

    text: str
    # ADR 0113: what it is about, when its first words hold more than that (a wish the first meeting
    # asked about); its page is headed by it. Without it, by the words themselves.
    title: NotRequired[str]


class NeedAnswer(TypedDict):
    need: SpaceSummary


class NeedList(TypedDict):
    """GET /needs: the quiet list, newest first."""

    needs: list[SpaceSummary]


class NeedKeepBody(TypedDict):
    """POST /needs/{id}/keep."""

    life: NeedLife  # static or open
    name: NotRequired[str]


class NeedKept(TypedDict):
    space: SpaceSummary


class NeedForgotten(TypedDict):
    """DELETE /needs/{id}."""

    ok: Literal[True]


class ShapeOption(TypedDict):
    id: str
    label: str
    #: The decision panel (COMPOSITION.md 2): what the option means, at most OPTION_NOTE_MAX; the approach
    #: it stands for; its picture where the choice is visual; what it would cost.
    note: NotRequired[str]
    approach: NotRequired[OptionApproach]
    picture: NotRequired[PictureRef]
    cost: NotRequired[float]
    currency: NotRequired[str]  # ISO 4217, beside `cost`
    life: NotRequired[KeepLife]  # on a keep ask's options only: how the need lives when picked


class ShapeAsk(TypedDict):
    """One thing that would shape the answer on screen; skipping it is always possible."""

    id: str
    ask: str
    why: NotRequired[str]
    options: list[ShapeOption]
    kind: NotRequired[AskKind]  # COMPOSITION.md 2, 3; omitted: scope
    resolved: NotRequired[str]  # the option id picked, when the panel keeps an answered question folded


class ShapeEvent(TurnStamp):
    """A once-need's turns only: at most 3 asks, before `done`. Sent when she sets them; a later one in
    the same turn replaces it (the talk thread may set them while parts are still being built)."""

    type: Literal["shape"]
    asks: list[ShapeAsk]


class OfferEvent(TurnStamp):
    """A once-need's turns only: at most one offer to keep it, before `done`. Sent when she sets it; a
    later one in the same turn replaces it (the talk thread may set it while parts are still being
    built)."""

    type: Literal["offer"]
    life: NeedLife  # static or open
    why: str
    why_code: NotRequired[Phrase]


OUTLINE_SLOTS_MAX = 3  # the need page's slots beside the answer (lumen/needs/slots.ts ROWS)
OUTLINE_HOLDS_MAX = 120  # what a slot will show, in a few words


#: How much a slot matters on its page (ADR NEXT-n): the model says it; the window decides the place from it
#: and from what the part holds (lumen/needs/slots.ts). Omitted: supporting.
SlotWeight = Literal["primary", "supporting", "aside"]


class OutlineSlot(TypedDict):
    """One slot of a need page's outline: a part promised before it is built."""

    id: str  # the id of the part that will fill it (its Block.id)
    kind: BlockKind  # the build fills table, checklist and timeline; others are refused
    title: str  # names its list, as a part's title does
    holds: str  # what it will show, in a few words: read on the outline while it is built
    variant: NotRequired[PartVariant]
    lines: NotRequired[int]  # lines it expects, 1..LINES_MAX, for its slot
    weight: NotRequired[SlotWeight]  # how much it matters on the page; omitted: supporting


class OutlineEvent(TurnStamp):
    """A need's turn with threads on: the page's plan before its parts; each slot is outlined at once and
    filled when its part arrives (a `blocks` event whose block id is the slot's)."""

    type: Literal["outline"]
    slots: list[OutlineSlot]  # 0..OUTLINE_SLOTS_MAX; none: her words alone
    #: The look she chose; omitted when the person chose one, or she named none.
    character: NotRequired[Character]
    #: COMPOSITION.md 1: `questions`, a project-like need starts with the questions that set its scope, in
    #: the decision panel; omitted: answer.
    mode: NotRequired[OutlineMode]


SlotState = Literal["building", "failed"]


class SlotEvent(TurnStamp):
    """A need's turn with threads on: one slot of the outline is being built, or could not be."""

    type: Literal["slot"]
    id: str
    state: SlotState
    reason: NotRequired[str]  # failed: in plain words
    reason_code: NotRequired[Phrase]  # the same, as a code the window translates


#: POST /run (NDJSON): every line a chat turn may stream. The last three are a draft's stage turn's.
TurnEvent = (
    StartEvent
    | TextEvent
    | ToolEvent
    | CardEvent
    | DoneEvent
    | ErrorEvent
    | BlocksEvent
    | RecalledEvent
    | SpokenEvent
    | ShapeEvent
    | OfferEvent
    | OutlineEvent
    | SlotEvent
    | FocusEvent
    | BeginEvent
    | SketchEvent
    | AskEvent
    | CoverageEvent
)


# --- how a page comes together (docs/concepts/next-gen-ui/COMPOSITION.md) -------------------------------

#: How a need's reply starts (COMPOSITION.md 1): answered first, or with the questions that set its scope.
OutlineMode = Literal["answer", "questions"]
#: A question of the decision panel (COMPOSITION.md 2, 3): one that sets the scope, one about a detail, or
#: keep, the closing question whose answer decides how the need lives.
AskKind = Literal["scope", "detail", "keep"]
#: The considered approach an option stands for: usual, the practice for the place or culture; economic;
#: special, the one that stands out.
OptionApproach = Literal["usual", "economic", "special"]
#: How a need lives once a keep ask's option is picked: a static or an open-ended project, or not kept.
KeepLife = Literal["static", "open", "none"]
ASKS_CEILING = 8  # questions in the decision panel at once; the setting asks_max moves within 1..this
OPTIONS_CEILING = 8  # options one question holds; the setting options_max moves within 2..this
OPTION_NOTE_MAX = 120  # an option's note, in a few words


class AskSayBody(TypedDict):
    """POST /spaces/{id}/asks/{ask_id}/say (NDJSON, TurnEvent): the person's words about one question, in
    its own thread; her short reply may replace that ask (a `shape` event with it changed)."""

    text: str


class DetailOption(TypedDict):
    """One way of doing a checklist line, in its layer."""

    id: str
    label: str
    note: NotRequired[str]  # at most OPTION_NOTE_MAX
    approach: NotRequired[OptionApproach]
    cost: NotRequired[float]
    currency: NotRequired[str]  # ISO 4217, beside `cost`
    picture: NotRequired[PictureRef]
    site: NotRequired[str]  # the supplier's page it came from
    chosen: NotRequired[bool]


class LetterDraft(TypedDict):
    """A letter or an email a line delivers: a draft only; nothing is sent this round."""

    to: str
    subject: str
    body: str


class ItemDetail(TypedDict):
    """GET /spaces/{id}/items/{record_id}/detail: the layer under one checklist line, composed for it."""

    key: str  # the line's item key (`<list>/<text>`), which stays when it is ticked
    title: str
    kind: ItemDetailKind
    brief: str  # what the decision needs, in a few sentences
    options: list[DetailOption]  # choose; empty otherwise
    plan: NotRequired[ShownBlocks]  # plan: its timeline as a part ("Plan to the day")
    letter: NotRequired[LetterDraft]  # letter
    assumed: bool  # figures not taken from the person or from something read
    composed: str  # ISO 8601


class DetailEvent(TurnStamp):
    """On the detail stream: the layer as composed."""

    type: Literal["detail"]
    detail: ItemDetail


#: POST /spaces/{id}/items/{record_id}/detail (NDJSON): her words as she composes, then the layer.
DetailStreamEvent = StartEvent | TextEvent | DetailEvent | DoneEvent | ErrorEvent


class ChooseBody(TypedDict):
    """POST /spaces/{id}/items/{record_id}/choose -> ItemDetail: one of the layer's options; the line's
    cost follows it."""

    option: str

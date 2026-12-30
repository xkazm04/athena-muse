"""Group `projects`: Think lab, where a person designs something large from an empty page (ADR 0101)."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import ChangeWay, Phrase
from athena.contracts.records import PictureRef

# --- Think lab (ADR 0101, docs/features/think-lab.md) -------------------------------------------------
# The design is areas that hold points. It moves only by a short list of changes, checked one by one at one
# door (`lab/changes.py`); nothing is ever deleted. An option of a question, an idea, a draft and a way out
# of a clash all carry the same list, so a pick changes the canvas at once and no model has to be waited for.

LAB_SENTENCE_MAX = 600  # what the person begins with
LAB_AREA_NAME_MAX = 30
LAB_POINT_NAME_MAX = 44
LAB_TEXT_MAX = 600  # a point's text, an idea's, a why
# the area of the person's thoughts that belong nowhere yet: only their own hand puts anything in it
LAB_LOOSE = "a_loose"
LAB_OWN_TEXT_MAX = 2000  # what the person writes by hand as a point's text, or as what an area is about
LAB_WORDS_MAX = 2000  # what the person says at once
LAB_WANTS_MAX = 4  # things she asks for in one turn
LAB_STEPS_MAX = 3  # where one reply of hers leads: one for each sentence
LAB_CHANGES_MAX = 40  # changes one answer of a model may hold
LAB_AREAS_MAX = 30
LAB_PARTS_MIN = 2  # of the sentence the cards stand under
LAB_PARTS_MAX = 7
LAB_POINTS_MAX = 4000
LAB_NEXT_MAX = 12
LAB_EACH_MAX = 12  # what each part of a place should have, by name
LAB_EACH_NAME_MAX = 30
LAB_SPOT_MAX = 200_000  # px a branch of the map is moved at most, either way

#: `draft`: Athena's, until the person keeps it or an answer settles it; `out`: taken out, never deleted.
LabState = Literal["draft", "kept", "out"]
#: Who a point comes from: the person's words or answer, Athena's draft or idea, or a page she read.
LabOrigin = Literal["person", "athena", "page"]
LabIdeaState = Literal["open", "taken", "refused"]
#: `clash`: something kept no longer fits; `order`: put the cards under one sentence; `look`: how it looks,
#: its options may show pictures; `tool`: a tool she has not got would help here.
LabAskKind = Literal["choice", "clash", "order", "look", "tool"]
#: What a round came from. `page`: found on the web, so it lands as drafts only; `hand`: changed by the person
#: themselves where it stands, without a model; `again`: what was just taken back stands again; `offer`: the
#: person took or left parts of what she would change.
#: `put`: what they said, put on the map after she answered it; it is taken back with those words.
LabSourceOf = Literal[
    "answer", "words", "put", "hand", "draft", "idea", "keep", "undo", "again", "page", "offer"
]
#: One decision to read, a branch with what hangs on it, or all of it from afar. `above`: all of the design at
#: once, seen from above, with these lit; `into`: the first of them stands in the middle, its parts around it.
LabNear = Literal["near", "area", "whole", "above", "into"]
#: `shaken`: kept, and it rested on something that was taken out.
LabWhat = Literal["new", "changed", "kept", "out", "clash", "shaken"]
#: `map`: she puts on the map what they said; `sheet`: she writes the design on one page; `beside`: she reads
#: where the decisions of the tool beside it stand on the map; `reach`: she goes through all of it for what
#: something new would touch.
LabDoingWhat = Literal["asks", "drafts", "words", "map", "reach", "sheet", "beside", "lookup", "picture"]
#: What something new does to a point that is there. `clash`: both cannot stand as they are; `changes`: it has
#: to be made anew or added to; `again`: it may still hold, somebody has to look; `helps`: it gets better.
LabHitHow = Literal["clash", "changes", "again", "helps"]
#: What a part of the page holds: what holds now and why, the sums that decide, what nobody has looked at yet,
#: what comes next with its day, what would show that this way is wrong, what is not decided, anything else.
LabSheetKind = Literal["decided", "sums", "checks", "steps", "wrong", "open", "more"]
LabToolName = Literal["pictures", "search"]
#: How a decision stands in the tool the thing is built with. `proven`: the thing itself shows it.
LabFactState = Literal["open", "proposed", "decided", "locked", "proven", "blocked"]
#: How it and its places on the map stand to each other. Known by itself: `theirs`, `ours`, `both` moved since
#: they were last compared; `new`: never compared; `open`: nothing is said there yet. Read by her: `same`,
#: `differs`, `missing` on the map. Said by the person: `apart`, it needs no place.
LabFactIs = Literal["same", "theirs", "ours", "both", "new", "open", "differs", "missing", "apart"]


class LabSource(TypedDict):
    """A page a point was read from."""

    url: str
    title: str


# One change to the design. Ids are short names (`a_fights`, `p_mercy`); an id a change of the same list adds
# may be used by the ones after it. The daemon gives another id where one is taken.


class LabAreaAdd(TypedDict):
    do: Literal["area_add"]
    id: str
    name: str  # at most LAB_AREA_NAME_MAX
    about: str  # what it answers, a few words; by hand all the person wrote
    beside: NotRequired[str]  # an area it stands with once the cards are ordered
    draw: NotRequired[str]  # what a picture of it would show: one plain scene, no writing in it
    each: NotRequired[list[str]]  # see LabArea


class LabAreaChange(TypedDict):
    do: Literal["area_change"]
    id: str
    name: NotRequired[str]
    about: NotRequired[str]
    draw: NotRequired[str]
    each: NotRequired[list[str]]


class LabAreaOut(TypedDict):
    """Its points go out with it."""

    do: Literal["area_out"]
    id: str
    why: str


class LabFigure(TypedDict):
    """One figure of what the person told: a number, a day, or neither while nobody knows it."""

    key: str
    n: NotRequired[float]
    unit: NotRequired[str]  # "EUR a month"
    day: NotRequired[str]  # YYYY-MM-DD


class LabSum(TypedDict):
    """A sum over the figures of a design (`lab/sums.py`). What it comes to is never kept."""

    rule: str  # "p_lease.rent * 12 + p_fit.price"
    unit: NotRequired[str]
    most: NotRequired[str]  # a rule too: what it may come to at most
    least: NotRequired[str]


class LabWorked(TypedDict):
    """What a sum comes to now. Neither `n` nor `day`: it cannot be known yet."""

    n: NotRequired[float]
    day: NotRequired[str]
    gap: NotRequired[float]  # how far it is from its limit, either way
    breaks: NotRequired[bool]  # with `gap`: whether it is on the wrong side of it
    missing: NotRequired[list[str]]  # what nobody knows of it; with `n`, that is left out of the sum


class LabPointAdd(TypedDict):
    do: Literal["point_add"]
    id: str
    area: str
    name: str  # what the canvas shows, at most LAB_POINT_NAME_MAX
    text: str  # what it decides, one or two sentences
    under: NotRequired[str]  # the point it is a part of; it stands in that one's area
    open: NotRequired[bool]  # see LabPoint
    each: NotRequired[list[str]]
    without: NotRequired[list[str]]  # see LabPoint
    group: NotRequired[str]  # a named group within a large area
    like: NotRequired[str]  # how the known example does it, when this is done differently or taken over
    sources: NotRequired[list[LabSource]]
    fact: NotRequired[bool]  # something the person told, which nobody decided
    figures: NotRequired[list[LabFigure]]
    sum: NotRequired[LabSum]


class LabPointChange(TypedDict):
    do: Literal["point_change"]
    id: str
    name: NotRequired[str]
    text: NotRequired[str]
    open: NotRequired[bool]
    each: NotRequired[list[str]]
    without: NotRequired[list[str]]  # see LabPoint
    group: NotRequired[str]
    like: NotRequired[str]
    follows: NotRequired[str]  # hers, on a kept point: what the person changed that makes its words untrue
    fact: NotRequired[bool]
    figures: NotRequired[list[LabFigure]]  # those with a new value; the others stay
    sum: NotRequired[LabSum]


class LabPointMove(TypedDict):
    """With all that is under it."""

    do: Literal["point_move"]
    id: str
    area: str
    under: NotRequired[str]  # the point it becomes a part of; omitted: right in the area


class LabPointOut(TypedDict):
    do: Literal["point_out"]
    id: str
    why: str
    follows: NotRequired[str]  # hers, on a kept point: what the person took out that it was only there for


class LabHold(TypedDict):
    """The person looked at it: it still holds, whatever changed under it."""

    do: Literal["hold"]
    id: str


class LabLinkAdd(TypedDict):
    """`point` rests on `on`. On a tie that is there it brings a new reason."""

    do: Literal["link"]
    point: str
    on: str
    why: str


class LabLinkOut(TypedDict):
    do: Literal["unlink"]
    point: str
    on: str


class LabWay(TypedDict):
    """One way out of a clash, an option of the question that follows it."""

    id: str
    label: str
    says: str
    changes: list[LabChange]


class LabClashAdd(TypedDict):
    do: Literal["clash"]
    a: str  # a point
    b: str  # the point it no longer fits
    why: str  # one sentence
    ask: NotRequired[str]  # the question that settles it
    ways: NotRequired[list[LabWay]]


class LabClashOver(TypedDict):
    """An open clash that was settled without its question: the two hold together as they are now."""

    do: Literal["clash_over"]
    id: str
    why: str  # one sentence: what settled it


class LabPart(TypedDict):
    """A part of the project's sentence, the head of a column of areas."""

    words: str
    areas: list[str]


class LabOrderSet(TypedDict):
    """The cards under one sentence; `under` stands below every column, for what runs through all of it."""

    do: Literal["order"]
    sentence: list[LabPart]
    under: list[str]


class LabLookSet(TypedDict):
    do: Literal["look"]
    words: str  # how it looks, in words a picture can be drawn from


LabChange = (
    LabAreaAdd
    | LabAreaChange
    | LabAreaOut
    | LabPointAdd
    | LabPointChange
    | LabPointMove
    | LabPointOut
    | LabHold
    | LabLinkAdd
    | LabLinkOut
    | LabClashAdd
    | LabClashOver
    | LabOrderSet
    | LabLookSet
)


class LabArea(TypedDict):
    id: str
    name: str
    about: str
    state: LabState
    hue: int  # 0 to HUE_MAX: tells areas apart and means nothing else
    each: NotRequired[list[str]]  # what each thing right in it should have, by name: one that lacks it shows
    picture: NotRequired[PictureRef]


class LabPoint(TypedDict):
    id: str
    area: str
    name: str
    text: str
    state: LabState
    origin: LabOrigin
    at_rev: int  # the design's revision when its words last changed
    under: NotRequired[str]  # the point it is a part of, in the same area; omitted: right in the area
    open: NotRequired[bool]  # not decided: its text says what about, and only the person can
    each: NotRequired[list[str]]
    without: NotRequired[list[str]]  # what the others beside it should have and it does not need
    group: NotRequired[str]
    like: NotRequired[str]
    sources: NotRequired[list[LabSource]]
    fact: NotRequired[bool]
    figures: NotRequired[list[LabFigure]]
    sum: NotRequired[LabSum]
    worked: NotRequired[LabWorked]  # with `sum`


class LabLink(TypedDict):
    point: str
    on: str
    why: str


class LabClash(TypedDict):
    id: str
    a: str
    b: str
    why: str


class LabWait(TypedDict):
    """Something only the person can decide, and what cannot go on before they did."""

    id: str
    waits: list[str]  # its own parts and what rests on it or on them, near and far


class LabLack(TypedDict):
    """What a point should have as the ones beside it, and nobody wrote."""

    id: str
    names: list[str]


class LabOut(TypedDict):
    """A point or an area taken out: named, so it can be asked back."""

    id: str
    name: str
    why: str


class LabOrder(TypedDict):
    sentence: list[LabPart]
    under: list[str]


class LabIdea(TypedDict):
    """Something this project could do differently. No part of the design until the person takes it."""

    id: str
    name: str
    text: str
    state: LabIdeaState
    changes: list[LabChange]
    touches: list[str]  # the points it would change


class LabOption(TypedDict):
    id: str
    label: str
    says: str  # what it means for the project
    changes: list[LabChange]  # what a pick does, at once
    touches: list[str]  # the points a pick would change
    draw: NotRequired[str]  # a look: what its picture shows
    picture: NotRequired[PictureRef]  # once it is drawn
    opens: NotRequired[LabToolName]  # of a `tool` question: a pick also opens that tool's place in Settings


class LabAsk(TypedDict):
    """One question. The first of `Lab.asks` is the one to show; the others are ready behind it."""

    id: str
    kind: LabAskKind
    ask: str
    why: str
    options: list[LabOption]
    touches: list[str]  # the points any of its options would change
    basis_rev: int  # the design it was written for
    advise: NotRequired[str]  # the option she would take
    because: NotRequired[str]
    clash: NotRequired[str]  # the clash it settles
    asked_for: NotRequired[bool]  # the person asked to decide this and waits for it; omitted on any other


class LabWords(TypedDict):
    name: str
    text: str


class LabChanged(TypedDict):
    id: str  # a point, an area or an idea
    what: LabWhat
    was: NotRequired[LabWords]  # what a changed or taken out point said before; only in the list of rounds


class LabHit(TypedDict):
    """What something new she offers would do to a point that is there."""

    id: str
    how: LabHitHow
    why: str


class LabOfferPart(TypedDict):
    """The smallest thing of an offer one can say yes or no to on its own."""

    id: str
    changes: list[LabChange]
    changed: list[LabChanged]  # what taking it does, after what it needs
    needs: NotRequired[list[str]]  # parts taken with it; left, it goes with them
    idea: NotRequired[str]  # the idea of hers it takes in
    hits: NotRequired[list[LabHit]]  # one, when the part is the tie or the clash that stands for it


class LabOffer(TypedDict):
    """What she would change, kept beside the design until the person takes or leaves each part. One at a
    time."""

    id: str
    at: str  # ISO 8601 UTC
    why: Literal["words", "own"]  # they said something, or it is of her own accord
    said: NotRequired[str]  # the person's words it answers
    reply: NotRequired[str]
    says: NotRequired[str]  # what it comes to for the whole design, once she has gone through all of it
    ask: NotRequired[str]  # what only the person can answer before they take it
    parts: list[LabOfferPart]  # each after those it needs
    basis_rev: int


class LabStep(TypedDict):
    """Where the map goes while one sentence of her reply is read: the first step with the first sentence, and
    so on. No ids and `whole` or `above`: all of it; no ids otherwise: it is about nothing on the map."""

    ids: list[str]
    near: LabNear


class LabReworked(TypedDict):
    """A sum that comes out otherwise after a round."""

    id: str
    was: LabWorked
    now: LabWorked


class LabEnded(TypedDict):
    """Two points that did not fit together and do now."""

    a: str
    b: str
    why: str  # what settled it


class LabRound(TypedDict):
    """One step of the design. Rounds are only ever added; taking one back is a round too."""

    id: str
    n: int
    at: str  # ISO 8601 UTC
    source: LabSourceOf
    changed: list[LabChanged]
    ask: NotRequired[str]  # the question, as asked
    answer: NotRequired[str]  # the option's label
    said: NotRequired[str]  # the person's own words
    idea: NotRequired[str]  # the idea's name, when the round took one or refused it
    taken: NotRequired[bool]  # with `idea`
    reply: NotRequired[str]  # Athena's
    wants: NotRequired[list[str]]  # what she asked for, at most LAB_WANTS_MAX; `reply` ends with them
    steps: NotRequired[list[LabStep]]  # with `reply`, at most LAB_STEPS_MAX; omitted when it shows nothing
    worked: NotRequired[list[LabReworked]]  # the sums it made come out otherwise
    ended: NotRequired[list[LabEnded]]  # the clashes she found settled
    looked_up: NotRequired[str]  # of a `page` round: what was searched for
    dropped: NotRequired[int]  # changes that did not fit and were left out; omitted when none
    took: NotRequired[int]  # of an `offer` round: how many parts they took, and how many they left
    left: NotRequired[int]
    overtook: NotRequired[list[str]]  # parts of her offer that no longer fit after this round, by name
    of: NotRequired[str]  # undo: the round it took back, every later one went with it; again: that undo
    taken_back: NotRequired[bool]


class LabDoing(TypedDict):
    """Something Athena is on now."""

    id: str
    what: LabDoingWhat
    since: str
    about: NotRequired[str]  # an area's name, or what is looked up


class LabTool(TypedDict):
    on: bool
    why: NotRequired[str]  # why not, in plain words
    why_code: NotRequired[Phrase]


class LabTools(TypedDict):
    pictures: LabTool
    search: LabTool


class LabTrouble(TypedDict):
    """The last thing she was on did not work. The design is untouched; POST /labs/{id}/think tries again."""

    what: LabDoingWhat
    reason: str
    reason_code: NotRequired[Phrase]


class LabSheetPart(TypedDict):
    kind: LabSheetKind
    name: str  # its heading, in the person's language
    lines: list[str]


class LabSheet(TypedDict):
    """The design on one page, to act on: written when the person asks for it, and kept as it was written."""

    at: str  # ISO 8601 UTC
    first: str  # what it all comes to, in a few sentences
    parts: list[LabSheetPart]
    behind: bool  # the design has changed since


class LabHeld(TypedDict):
    """Why she prepares nothing for now although nothing failed: a plan or a budget is running low. Answers
    and the person's own words still work; she goes on by herself after the next round once there is room."""

    reason: str
    reason_code: NotRequired[Phrase]


class LabFact(TypedDict):
    """One decision of the tool beside the design. Its words are as they stand there."""

    key: str
    name: str
    area: str
    asks: str
    words: str  # empty while it is open
    state: LabFactState
    fails: NotRequired[list[str]]  # checks of the thing itself that do not pass
    points: list[str]  # where it stands on the map
    stands: LabFactIs
    was: NotRequired[str]  # what it said when they were last compared, when it says something else now
    says: NotRequired[str]  # what differs, in her words
    words_here: NotRequired[str]  # what it would say, were the map right


class LabBeside(TypedDict):
    """The tool the thing is built with, kept in step with the design. Nothing is written over on either side:
    what moved there is brought here by Athena, what moved here goes there as a proposal."""

    tool: str
    address: str
    game: str
    title: str
    at: str  # when it was last read
    trouble: NotRequired[str]  # it did not answer when it was asked last; `facts` are of `at`
    trouble_code: NotRequired[Phrase]
    facts: list[LabFact]


class LabGame(TypedDict):
    id: str
    title: str


class LabGames(TypedDict):
    address: str
    games: list[LabGame]


class LabBesideBody(TypedDict):
    """`games`: what stands at `address`, answers LabGames; `bring` answers LabMoved, all others the lab."""

    do: Literal["games", "connect", "leave", "look", "compare", "fits", "bring", "propose"]
    address: NotRequired[str]
    game: NotRequired[str]
    keys: NotRequired[list[str]]  # of `fits`; one of `bring` and `propose`
    words: NotRequired[str]  # of `propose`


class Lab(TypedDict):
    """One design as it stands, without what was taken out. `rev` grows with everything here."""

    space_id: str
    name: str
    sentence: str
    rev: int
    areas: list[LabArea]  # in the order they came
    points: list[LabPoint]  # in the order they came
    links: list[LabLink]
    clashes: list[LabClash]
    ideas: list[LabIdea]  # open ones
    out: list[LabOut]
    next: list[LabWait]  # open points, the one most waits for first; at most LAB_NEXT_MAX
    lacks: list[LabLack]
    asks: list[LabAsk]
    doing: list[LabDoing]
    rounds: int  # how many there are
    tools: LabTools
    order: NotRequired[LabOrder]
    look: NotRequired[str]
    turn: NotRequired[LabRound]  # the round with her last words, which wait for an answer when it has `wants`
    last: NotRequired[LabRound]  # the person's newest round that stands, what "Take it back" takes
    trouble: NotRequired[LabTrouble]
    held: NotRequired[LabHeld]
    way: NotRequired[ChangeWay]  # left out: `do`
    offer: NotRequired[LabOffer]
    sheet: NotRequired[LabSheet]
    beside: NotRequired[LabBeside]


class LabSummary(TypedDict):
    space_id: str
    name: str
    sentence: str
    areas: int
    points: int
    updated: str


class LabList(TypedDict):
    labs: list[LabSummary]


class LabNew(TypedDict):
    sentence: str


class LabAnswerBody(TypedDict):
    """An option, or `skip`: not now. She does not ask a skipped question again in the same words."""

    ask_id: str
    option_id: NotRequired[str]
    skip: NotRequired[bool]


class LabSayBody(TypedDict):
    text: str
    about: NotRequired[list[str]]  # the points or areas pointed at
    ask_id: NotRequired[str]  # an answer in the person's own words to that question
    option_id: NotRequired[str]  # of that question: picked first, and the words are what they say beside it
    first: NotRequired[bool]  # what they change is offered this time, also where she does things at once


class LabHandBody(TypedDict):
    """What the person changed by hand: the same list of changes as an option's, checked at the same door."""

    changes: list[LabChange]


class LabKeepBody(TypedDict):
    """Drafts to keep, or to leave out. An area's id means all of its drafts."""

    ids: list[str]
    keep: bool


class LabIdeaBody(TypedDict):
    take: bool


class LabOff(TypedDict):
    """How far the person moved a branch from where the map puts it, in px at 100 %, with all under it."""

    id: str
    x: float  # from -LAB_SPOT_MAX to LAB_SPOT_MAX, and so is y
    y: float


class LabShown(TypedDict):
    """What is unfolded of one branch, where that differs from the depth of the whole map."""

    id: str
    shows: Literal[0, 1, 2]  # nothing, the few that carry it, all that hangs right on it


class LabSide(TypedDict):
    id: str  # an area
    side: Literal["right", "left"]  # in a window that is read from the left


class LabPlaces(TypedDict):
    """How the design's map was left. No part of the design: no round, no revision, and no undo here. A PUT
    takes the place of all of it."""

    offs: list[LabOff]
    depth: Literal[1, 2, 3]  # what carries it, the main decisions, everything
    own: list[LabShown]
    sides: list[LabSide]  # an area stays on its side when others grow


class LabWayBody(TypedDict):
    way: ChangeWay


class LabOfferBody(TypedDict):
    """Parts of the offer that waits. What a part taken needs is taken with it, and what needs a part left is
    left with it. One round, also when nothing was taken."""

    take: list[str]
    leave: list[str]


class LabMoved(TypedDict):
    lab: Lab
    round: LabRound


class LabRounds(TypedDict):
    rounds: list[LabRound]  # newest first

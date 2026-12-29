"""Swarms (docs/concepts/swarms): one signed plan, several contained agents, chapters at the end."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase
from athena.contracts.projects import CodingAgent, RunCheck, RunUsed

SwarmStatus = Literal[
    "drafting", "to_sign", "working", "asking", "paused", "finishing", "handed_over", "stopped", "failed"
]
#: `yardstick` writes the tests a piece must pass, `build` does the work, `look_up` answers a question.
PieceKind = Literal["yardstick", "build", "look_up"]
PieceStatus = Literal["waiting", "working", "judging", "joined", "dropped", "asking"]
#: `lost`: the computer it ran on was not heard from; that says nothing about the work.
TryStatus = Literal["starting", "working", "checking", "passed", "failed", "lost", "stopped"]
#: `unsure` is never a pass.
SwarmVerdict = Literal["accept", "again", "unsure"]
#: `widen`: the piece may change a file more, which no other piece holds.
SwarmChange = Literal["split", "repeat", "drop", "add", "yardstick", "widen"]


class SwarmReview(TypedDict):
    verdict: SwarmVerdict
    remarks: str  # the reviewer's words, shown as such
    #: It would have sent this back once more: it is in since its tests pass and it was sent back often
    #: enough. `remarks` is what it still holds against it, for the person to weigh.
    open: NotRequired[bool]


class SwarmTry(TypedDict):
    """One agent's go at a piece. Of several for one piece at most one is joined, of a `look_up` all that
    are accepted."""

    id: str
    agent: CodingAgent
    status: TryStatus
    started: str
    device: NotRequired[str]  # a paired computer's id; omitted for this one
    ended: NotRequired[str]
    used: NotRequired[RunUsed]
    checks: NotRequired[list[RunCheck]]
    review: NotRequired[SwarmReview]
    reason: NotRequired[str]  # why it failed, was lost or stopped; of a `look_up`: what was not kept
    reason_code: NotRequired[Phrase]
    joined: NotRequired[bool]  # its work, or its claims, are in


class SwarmPiece(TypedDict):
    id: str  # empty in a body: a new one
    kind: PieceKind
    title: str
    done_when: str
    area: list[str]  # the folders and files it may change, from the repository's top; empty for `look_up`
    after: list[str]  # the pieces joined before it starts
    attempts: int  # how many agents try it at once; the best is kept, of a `look_up` all; 1 is usual
    chapter: str  # a SwarmChapter's id
    status: PieceStatus
    tries: list[SwarmTry]
    reason: NotRequired[str]  # why it was dropped or asks
    reason_code: NotRequired[Phrase]


class SwarmChapter(TypedDict):
    """What the person reads and signs, or leaves out, as one."""

    id: str  # empty in a body: a new one
    title: str
    what: str
    run: NotRequired[str]  # the AgentRun whose card hands it over; omitted until then and for research
    findings: NotRequired[list[str]]  # of research: the ids of the records it kept


class SwarmLimits(TypedDict):
    """What the signature allows. `workers` gives back; the other three only fill up."""

    workers: int  # agents at once on this computer
    tokens_max: int
    minutes_max: int
    tries_max: int


class SwarmUsed(TypedDict):
    tokens: int  # as the agents' programs and Athena's own calls said, and `assumed`
    #: Of `tokens`: what was set aside for tries that ended without saying what they used, counted in full so
    #: that the limit holds; omitted when every one said.
    assumed: NotRequired[int]
    held: int  # set aside for the tries that work now
    minutes: int  # while the computer was awake
    tries: int


class SwarmDecision(TypedDict):
    """What Athena decided by herself within the signature, in the order it happened."""

    at: str
    what: SwarmChange
    piece: str
    why: str
    why_code: NotRequired[Phrase]  # omitted when the words are a model's
    before: NotRequired[str]  # of a corrected yardstick: the lines that went
    after: NotRequired[str]  # and those that came


class SwarmQuestion(TypedDict):
    """What stops a piece until the person says. `options` in words; an answer names one by its place."""

    id: str
    piece: NotRequired[str]
    text: str
    options: list[str]
    text_code: NotRequired[Phrase]  # omitted when the words are a model's
    options_code: list[Phrase]


class SwarmDevice(TypedDict):
    """A paired computer that may help. `ready` is false with the reason it cannot now."""

    id: str
    name: str
    ready: bool
    workers: int
    chosen: bool  # the plan lets it work
    reason: NotRequired[str]
    reason_code: NotRequired[Phrase]


class Swarm(TypedDict):
    id: str
    space_id: str
    goal: str  # a Goal's id; empty for research in a project without a folder
    title: str
    status: SwarmStatus
    pieces: list[SwarmPiece]
    chapters: list[SwarmChapter]
    limits: SwarmLimits
    used: SwarmUsed
    devices: list[SwarmDevice]
    test_with: list[str]  # how one test file is run, `{files}` in each; signed with the plan
    rev: int  # of the plan: rises when it is drafted and with every change before the signature
    decisions: list[SwarmDecision]
    created: str
    signed: NotRequired[str]
    ended: NotRequired[str]
    question: NotRequired[SwarmQuestion]
    reason: NotRequired[str]  # why it paused, stopped or failed
    reason_code: NotRequired[Phrase]
    #: Why one agent would do the whole goal as well: by the plan's shape, with a code, or in the planner's
    #: words. Omitted when several are of use.
    alone: NotRequired[str]
    alone_code: NotRequired[Phrase]
    #: The checks that failed before the swarm did anything: what they come to says nothing of its work.
    red_before: NotRequired[list[str]]


class Swarms(TypedDict):
    """GET /spaces/{id}/swarms, newest first."""

    swarms: list[Swarm]
    able: bool  # whether one could start here now
    reason: NotRequired[str]  # why not
    reason_code: NotRequired[Phrase]


class SwarmBody(TypedDict):
    """POST /spaces/{id}/swarms: draft a plan for a goal of the roadmap, or for a question."""

    goal: NotRequired[str]
    question: NotRequired[str]


class SwarmPlanBody(TypedDict):
    """POST /swarms/{id}, before the signature: an omitted part stays, a list given replaces the list."""

    pieces: NotRequired[list[SwarmPiece]]  # their status and tries are not read
    chapters: NotRequired[list[SwarmChapter]]
    limits: NotRequired[SwarmLimits]
    devices: NotRequired[list[str]]  # the ids of those that may help
    test_with: NotRequired[list[str]]


class SwarmSignBody(TypedDict):
    """POST /swarms/{id}/sign: the plan that was read. Another one than the present is not signed."""

    rev: int


class SwarmStopBody(TypedDict):
    """POST /swarms/{id}/stop. Before the signature only `false` is taken: it drops the plan."""

    hand_over: bool  # what is joined becomes chapters; false drops it


class SwarmAnswerBody(TypedDict):
    """POST /swarms/{id}/answer."""

    question: str
    option: int


class SwarmAnswer(TypedDict):
    """Every POST about one swarm answers with it as it stands."""

    swarm: Swarm


class Helper(TypedDict):
    device: str
    name: str
    agreed: bool
    reason: NotRequired[str]  # why it cannot be agreed to: its pairing is without `work`
    reason_code: NotRequired[Phrase]


class Helping(TypedDict):
    """GET and POST /spaces/{id}/helping: which paired computers may have this one work on the project's
    repository, as its owner agreed here. Always in the sandbox."""

    helpers: list[Helper]
    workers: int
    reason: NotRequired[str]  # why this computer would take no work on it now, whoever is agreed
    reason_code: NotRequired[Phrase]


class HelpingBody(TypedDict):
    devices: list[str]
    workers: int


# --- between paired computers, grant `work` ---------------------------------------------------------------


class WorkOffer(TypedDict):
    """One repository this computer would work on for the asking one."""

    repo: str  # its first commit's id, which two copies of one repository share
    free: int
    agents: list[CodingAgent]
    has: list[str]  # commits it has, newest first, so a bundle can leave them out


class WorkOffers(TypedDict):
    """GET /peer/work."""

    offers: list[WorkOffer]
    reason: NotRequired[str]  # why none
    reason_code: NotRequired[Phrase]


class WorkOrder(TypedDict):
    """The head of POST /peer/work; the git bundle follows it. No command is in it and none is taken."""

    job: str  # the try's id: the same order twice starts once
    repo: str
    base: str
    kind: PieceKind
    title: str
    done_when: str
    area: list[str]
    tests: list[str]  # test files in `base` its work must pass and may not change
    remarks: list[str]  # of the reviewer on an earlier try
    minutes: int


class WorkState(TypedDict):
    """GET /peer/work/{job}. The result is a bundle at /peer/work/{job}/result once `head` is there."""

    job: str
    status: TryStatus
    head: NotRequired[str]
    used: NotRequired[RunUsed]
    checks: NotRequired[list[RunCheck]]
    reason: NotRequired[str]
    reason_code: NotRequired[Phrase]

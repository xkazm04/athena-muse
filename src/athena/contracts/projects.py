"""Group `projects`: a project itself, its export, what waits in it, standing projects and open work."""

from __future__ import annotations

from typing import Any, Literal, NotRequired, TypedDict

from athena.contracts.base import EngineId, ExportLeftOut, NeedLife, Phrase, RecordKind
from athena.contracts.character import Character
from athena.contracts.many import SpaceLooked
from athena.contracts.partner import SightClosed
from athena.contracts.portfolio import ProjectReading
from athena.contracts.routines import SkipReason
from athena.contracts.settings import Look, Manner, MemorySettings, Person

NAME_MAX = 60
BRIEF_MAX = 1600
EXPORT_SCHEMA = 1  # the shape of a bundle `GET /export` answers (export.md)
PENDING_MAX = 100  # items one pending list shows, most urgent first; its counts count them all
SpacePhase = Literal["active", "delivered", "closed"]  # a project's life (projects.md): grow, close
#: What waits on the person in a project when they come back to it (vision 3.4): a card to sign, a twin's
#: draft held for a signature, an action that may have happened, a request or promise past due, a
#: routine whose last run failed, or one that missed runs while the daemon was asleep.
PendingKind = Literal[
    "card",
    "twin_draft",
    "unknown",
    "overdue_request",
    "overdue_commitment",
    "day",  # something on its page has its day
    "behind",  # something on its page is behind its day and still open
    "routine_failing",
    "routine_blocked",  # only the person can end it: a sign-in, the browser, an engine, a budget
    "routine_missed",  # told, never counted: nothing is asked of the person
]


class SpaceCounts(TypedDict):
    episodes: int
    facts: int
    records: NotRequired[int]  # records it keeps (one per key): a project kept from a need holds no facts


class SpaceGoals(TypedDict):
    done: int
    of: int  # all that were not dropped


class SpaceSummary(TypedDict):
    id: str
    name: str
    brief: str
    apps: list[str]
    hue: int
    created: str  # ISO 8601 UTC
    updated: str
    counts: SpaceCounts
    kinds: NotRequired[list[RecordKind]]  # the record kinds it keeps; omitted when none
    #: ADR 0038: false when core's facts are kept out of its recall; omitted while they come in (the
    #: default). Of core's exchanges only those marked as about this project reach it (ADR 0119).
    core_recall: NotRequired[bool]
    #: ADR 0119: why the conversation outside any project may not read this one; omitted while it may.
    partner_sight: NotRequired[SightClosed]
    phase: NotRequired[SpacePhase]  # delivered or closed; omitted while active
    #: Its own engine, over the Settings choice, on every surface of the project (ADR 0032 as amended);
    #: omitted when it follows Settings.
    engine: NotRequired[EngineId]
    model: NotRequired[str]  # its own model for that engine; omitted for the engine's default
    #: What waits on the person there (GET /spaces and GET /spaces/{id} only); omitted when nothing does.
    pending: NotRequired[PendingCounts]
    #: What its schedules found or saw change since the person last looked (GET /spaces and GET
    #: /spaces/{id} only); omitted when nothing.
    finds: NotRequired[int]
    #: When it was last used (GET /spaces and GET /spaces/{id} only): its last turn, or `updated` if later.
    #: What "newest first" goes by.
    used: NotRequired[str]
    #: How it lives (LIFECYCLE.md): a need not kept yet, or an open-ended project; omitted for a static
    #: project, the default. A once-need is listed by GET /needs, never by GET /spaces.
    life: NotRequired[NeedLife]
    expires: NotRequired[str]  # a once-need only: when it is forgotten (ISO 8601 UTC)
    #: Kept from a need: the reply it was kept with, whose words stay on its page ("" when there was none).
    kept_turn: NotRequired[str]
    #: A signed build-up made it, so it has a workspace (GET /spaces/{id}/workspace); omitted otherwise.
    built_up: NotRequired[bool]
    #: A design worked on in Think lab (GET /labs/{id}, ADR 0101); omitted for every other project.
    lab: NotRequired[bool]
    #: An Athena is made in it (GET /makings/{id}, ADR 0192); omitted for every other project.
    making: NotRequired[bool]
    #: Nothing is in it yet (ADR 0106): no record, file, site, app or twin, and, where no build-up made it, no
    #: word said or kept. Omitted otherwise, for an open-ended project, whose `goals` say how it stands, and
    #: beside `onboarding`.
    empty: NotRequired[bool]
    #: It has a folder, and nobody signed how she works in it yet; omitted otherwise.
    onboarding: NotRequired[bool]
    #: How many of an open-ended project's goals are done; omitted when it has none.
    goals: NotRequired[SpaceGoals]
    #: How it stands in her reading (GET /spaces and GET /spaces/{id} only); omitted until she has read it.
    reading: NotRequired[ProjectReading]
    #: She looks after it and works nothing in it (ADR 0189); omitted for every other project.
    looked: NotRequired[SpaceLooked]
    #: How its page wears Lumen (ADR NEXT-a, lumen.md); omitted when none was chosen, and the window wears
    #: the core look with the space's hue.
    character: NotRequired[Character]


class SpacePatch(TypedDict):
    """POST /spaces/{id}: what to change; an omitted key is kept. `character` is stored as the person's
    (`by: "person"`, no `why`) whatever was sent; null clears it."""

    name: NotRequired[str]
    brief: NotRequired[str]
    apps: NotRequired[list[str]]
    hue: NotRequired[int]
    character: NotRequired[Character | None]


class PendingItem(TypedDict):
    """One thing waiting on the person in a project, in plain words, with what it is about."""

    kind: PendingKind
    ref: str  # the card, receipt, record or routine it is about; "" where a page keeps it to itself
    line: str  # plain words, never a message body
    since: NotRequired[str]  # when it began to wait: filed, done, due, run, or woken
    reason: NotRequired[SkipReason]  # why a routine is blocked, so the window can say where to end it


class PendingCounts(TypedDict):
    total: int  # what the person can act on; a run missed while asleep is not in it
    cards: int  # cards to sign, other than a twin's
    drafts: int  # a twin's drafts and notes held for a signature
    unknown: int  # actions that may have happened: nobody heard whether they went
    overdue: int  # requests and promises past due
    days: int  # its page has something for today, or behind its day: each told as one
    routines: int  # routines failing, or blocked until the person acts


class PendingView(TypedDict):
    """GET /spaces/{id}/pending: what waits on the person in a project when they come back to it."""

    space_id: str
    items: list[PendingItem]  # the most urgent kind first, oldest first within it; at most PENDING_MAX
    counts: PendingCounts  # every item, shown or not
    at: str  # when it was read


class PhaseBody(TypedDict):
    """POST /spaces/{id}/phase: active -> delivered -> active (grow) or closed; closed is final."""

    phase: SpacePhase


class RetentionLine(TypedDict):
    """One kind of thing a project keeps: what it is, how many, and how long it stays (plain words)."""

    what: str
    count: int
    kept: str
    what_code: NotRequired[Phrase]
    kept_code: NotRequired[Phrase]


class Retention(TypedDict):
    """What a project keeps and for how long, and what was stopped (ADR 0049). `kept` lists each kind
    it holds (none at 0); `stopped` is what closing it just did on the answer to closing, else what
    stands stopped in a closed project ([] in one that is not closed)."""

    space_id: str
    kept: list[RetentionLine]
    stopped: list[str]
    elsewhere: str  # what of it is on paired devices, in plain words
    erase: str  # what erasing it does, in plain words
    stopped_code: NotRequired[list[Phrase]]
    elsewhere_code: NotRequired[Phrase]
    erase_code: NotRequired[Phrase]


class PhaseAnswer(SpaceSummary):
    """The answer to POST /spaces/{id}/phase: the project, and on the answer to closing it, what it
    keeps and what closing stopped (ADR 0049)."""

    retention: NotRequired[Retention]


class SpaceList(TypedDict):
    """List routes answer wrapped, never as a bare array."""

    spaces: list[SpaceSummary]


class SpaceErased(TypedDict):
    id: str
    episodes: int
    facts: int
    turns: int
    #: Another program held one of its files open: all else is gone, and what is left goes at the next start.
    left: NotRequired[Literal[True]]


class ActiveSpace(TypedDict):
    space_id: str


# --- leaving with your data (docs/features/export.md) ----------------------------------------------


class ExportManifest(TypedDict):
    format: Literal["athena-export"]
    schema: int  # EXPORT_SCHEMA
    version: str  # the daemon's VERSION
    exported: str  # ISO 8601 UTC
    sections: dict[str, int]  # rows carried per section of `data`
    left_out: list[ExportLeftOut]


class ExportSettings(TypedDict):
    """The person's preferences, without a secret: the look, what she calls them, her manner, memory's
    retention, the engine chosen (omitted when none was) and the active project."""

    look: Look
    person: Person  # ADR 0110
    manner: Manner
    memory: MemorySettings
    engine: NotRequired[EngineId]
    engine_model: NotRequired[str]  # the model chosen with it; omitted for its default
    active_space_id: str


class ExportBundle(TypedDict):
    """GET /export: everything the person made here that can travel, as rows per section (projects
    are `spaces`, conversations `turns`), JSON text read back into JSON."""

    manifest: ExportManifest
    settings: ExportSettings
    data: dict[str, list[dict[str, Any]]]


class SpaceEngineBody(TypedDict):
    """POST /spaces/{id}/engine: the project's own engine, and model (the engine's default when
    omitted). DELETE /spaces/{id}/engine puts the project back on the Settings choice (with
    `?override=true` over a hold, ADR 0055)."""

    engine: EngineId
    model: NotRequired[str]
    override: NotRequired[bool]  # ADR 0055: switch without a passing replay; recorded as a receipt


# --- static projects: schedules and what changed ------------------------------------------------------


class ScheduleBody(TypedDict):
    """POST /spaces/{id}/schedules: a `fetch` routine. One of `every_minutes` and `at` is given."""

    name: str
    url: str  # on a site the person trusted
    ask: str  # what to keep from the page
    every_minutes: NotRequired[int]
    at: NotRequired[str]  # HH:MM on this computer's clock


class SeenAnswer(TypedDict):
    """POST /spaces/{id}/seen: the person looked; `since` is when they looked before (omitted: never)."""

    since: NotRequired[str]


class SeenBody(TypedDict):
    """POST /spaces/{id}/seen: what the person was shown was read then (`SinceAnswer.at`); anything newer
    stays new. Omitted: now."""

    until: NotRequired[str]


class ChangeItem(TypedDict):
    at: str
    kind: str  # a record kind, `run`, or `due`
    title: str
    code: NotRequired[Phrase]


class SinceAnswer(TypedDict):
    """GET /spaces/{id}/since: what changed since the person last looked, newest first."""

    since: NotRequired[str]
    at: str  # when this was read: what `seen` answers with
    changes: list[ChangeItem]
    lines: NotRequired[int]  # how many the strip shows before folding the rest (a setting)


BackstopAnswerWord = Literal["yes", "no"]


class BackstopState(TypedDict):
    """The Windows Task Scheduler entry that starts Athena for her schedules after she was quit."""

    available: bool  # false off Windows, and in a run the desktop app did not start
    registered: bool  # the entry is there now
    answer: NotRequired[BackstopAnswerWord]  # omitted until the person says
    problem: NotRequired[str]  # why Windows did not take or drop it, in plain words
    problem_code: NotRequired[Phrase]


class AwakeState(TypedDict):
    """Whether Athena may keep the computer awake while she works, and whether she does (ADR 0103)."""

    available: bool  # false where she cannot do it (off Windows)
    answer: NotRequired[BackstopAnswerWord]  # omitted until the person says; nothing is held before a yes
    plugged: bool  # on mains now; on battery the computer goes to sleep as it always does
    held: bool  # she keeps it awake now


class StandingView(TypedDict):
    """GET /standing, POST /standing/backstop and POST /standing/awake: what keeps running with the window
    closed."""

    active: int  # schedules that are on, on trusted sites, in projects that are not closed
    night: int  # open-ended projects a night run can work; any of these above 0 or true keeps the tray
    #: She renews herself and comes back after a restart (ADR 0212), so she stays; omitted when not.
    renews: NotRequired[bool]
    #: Projects here that are on another computer of the person too: she keeps them in step. Omitted at none.
    both: NotRequired[int]
    backstop: BackstopState
    awake: AwakeState


class BackstopBody(TypedDict):
    agree: bool


class AwakeBody(TypedDict):
    agree: bool


class LoadPoint(TypedDict):
    """One minute of this computer. A figure that could not be read is left out."""

    at: str
    ram_pct: NotRequired[float]  # the mean of the minute, as the next one
    cpu_pct: NotRequired[float]
    runs: int  # agent runs that worked, in all projects
    agents: int  # agent programs, those of a swarm and of a paired computer's work too
    agents_mb: NotRequired[int]  # what they and all they started had in memory
    waited: NotRequired[bool]  # something was to begin and waited for room


class LoadView(TypedDict):
    """GET /load?hours=24 (1 to 168): how hard this computer worked (ADR 0217), the oldest minute first. A
    longer time than 24 hours answers one point for each ten minutes."""

    points: list[LoadPoint]
    ram_limit: float  # `room_ram_pct` and `room_cpu_pct` as they are set now
    cpu_limit: float
    at_once: int  # `runs_at_once`
    held: NotRequired[str]  # why nothing begins now
    held_code: NotRequired[Phrase]


class RoutineRemoved(TypedDict):
    """DELETE /routines/{id}: a schedule removed (a `fetch` only). What it found stays."""

    ok: Literal[True]


# --- open-ended projects: adopting, the roadmap and agent runs ----------------------------------------


class AdoptBody(TypedDict):
    """POST /adopt: start a project from a folder on this computer. Nothing is written inside it."""

    path: str


class AdoptAnswer(TypedDict):
    space_id: str
    buildup_id: str


GoalStatus = Literal["proposed", "queued", "running", "review", "done", "failed", "dropped"]
#: How much she decides at night: picks from the priorities, proposes and waits, or runs only what is queued.
NightAutonomy = Literal["picks", "approves", "written"]
Containment = Literal["none", "sandbox"]
CodingAgent = Literal["claude_code", "codex"]
RunStatus = Literal["running", "review", "done", "failed", "stopped"]


class Priority(TypedDict):
    id: str  # empty in a body: a new one
    title: str
    why: NotRequired[str]


class Goal(TypedDict):
    id: str  # empty in a body: a new one
    priority: str  # a Priority's id
    title: str
    done_when: str
    status: GoalStatus
    #: Queued to go on from the work an earlier run of this goal left (an AgentRun id whose `kept` is true);
    #: omitted when the next run starts over.
    continues: NotRequired[str]
    #: She wrote it by herself: when few were left (`Roadmap.refills`), or for what a second reader found
    #: (`Roadmap.mends`).
    by_her: NotRequired[bool]
    mends: NotRequired[str]  # the waiting run (an AgentRun id) whose remarks it is to settle (ADR 0239)


class PutsIn(TypedDict):
    """The person's standing word that Athena puts finished work into the project herself (ADR 0213). It is
    of this computer alone. The window's own route writes it, and an app the person signed for that (ADR
    0231). Work is always done on a branch of its own."""

    since: str  # when it was given
    branch: str  # the one branch it is for, as it was read; checked out on another one, nothing goes in
    push: bool  # what goes in is sent to `remote` first, and stands here once it is there
    remote: NotRequired[str]  # the address it was given for; another one ends the sending
    #: It is given for work an agent did without a sandbox too (ADR 0215); omitted when not.
    open: NotRequired[bool]
    today: int  # how many pieces went in by it today


class PutsInView(TypedDict):
    """GET /spaces/{id}/puts-in, and what POST and DELETE answer."""

    given: NotRequired[PutsIn]
    #: What a yes would be for, as the folder stands now. Omitted without a folder or a branch checked out.
    branch: NotRequired[str]
    remote: NotRequired[str]  # where that branch is sent, without anything secret in it; omitted when nowhere
    #: Why it cannot be given, or holds everything back at the moment; omitted when neither.
    reason: NotRequired[str]
    reason_code: NotRequired[Phrase]


class PutsInBody(TypedDict):
    """POST /spaces/{id}/puts-in: the yes names what was read."""

    branch: str
    push: bool
    remote: NotRequired[str]  # with `push`
    open: NotRequired[bool]  # also for work done without a sandbox: read and ticked by itself


class SecondReader(TypedDict):
    agent: CodingAgent
    model: NotRequired[str]  # omitted: the agent's usual one


class AgentCommand(TypedDict):
    """A command an agent may run besides the checks (ADR 0241, `openwork/allowed.py`)."""

    command: str  # without a sign that a shell reads
    further_arguments: bool  # false: exactly as written
    when: NotRequired[str]  # when to run it, in a few words for the agent


class Roadmap(TypedDict):
    """GET and POST /spaces/{id}/roadmap. Lists are in the person's order, first is most important."""

    priorities: list[Priority]
    goals: list[Goal]
    autonomy: NightAutonomy
    containment: Containment
    agents: list[CodingAgent]  # preferred first
    checks: list[str]  # the commands a run must pass, as the person agreed them
    setup: list[str]  # run in a run's fresh copy before its agent starts, as the person agreed them
    unsandboxed_agreed: bool  # without it no run starts while containment is `none`
    #: The person said yes to the project's own tests (ADR 0105): while `checks` is empty a run must pass
    #: the test command the folder's files name, and the first merged one that ran it puts it into `checks`.
    #: It stays true beside a command that came there so. Omitted when false.
    own_tests: NotRequired[bool]
    folder: NotRequired[str]  # the folder it was adopted from; omitted when it has none
    #: With containment `sandbox`: an agent that no sandbox on this computer can hold may work without one all
    #: the same; the others stay contained (ADR 0215). A consent of its own, of this computer. Omitted when
    #: not given.
    open_agents: NotRequired[bool]
    #: She writes further goals of the first priority when few are left (ADR 0216). Omitted when not.
    refills: NotRequired[bool]
    #: What a second reader holds against finished work she has mended by herself, at most three times for the
    #: same pieces, and what it does not call serious becomes goals (ADR 0239). Omitted when not.
    mends: NotRequired[bool]
    #: Who reads finished work beside the project's own model, and builds nothing for it (ADR 0235).
    #: Omitted: the project's agent of the other maker, when it has one.
    second_reader: NotRequired[SecondReader]
    #: What an agent without a sandbox may run besides the checks, as the person agreed it; Athena runs none
    #: of it herself. Omitted when there is none.
    may_run: NotRequired[list[AgentCommand]]
    simulated: NotRequired[bool]  # its priorities and goals were written by the scripted engine
    #: A project kept from a need has no folder: she drafts its first roadmap from what was said in it
    #: (POST /spaces/{id}/roadmap/draft). True while she is; the project changes when she is done.
    drafting: NotRequired[bool]
    draft_problem: NotRequired[str]  # why her last draft did not come, in plain words
    draft_problem_code: NotRequired[Phrase]


class RoadmapBody(TypedDict):
    """POST /spaces/{id}/roadmap: an omitted part is left as it is; a list given replaces the list."""

    priorities: NotRequired[list[Priority]]
    goals: NotRequired[list[Goal]]
    autonomy: NotRequired[NightAutonomy]
    containment: NotRequired[Containment]
    agents: NotRequired[list[CodingAgent]]
    checks: NotRequired[list[str]]
    setup: NotRequired[list[str]]
    unsandboxed_agreed: NotRequired[bool]
    own_tests: NotRequired[bool]
    open_agents: NotRequired[bool]
    refills: NotRequired[bool]
    mends: NotRequired[bool]
    second_reader: NotRequired[SecondReader | None]  # null: nobody of its own any more
    may_run: NotRequired[list[AgentCommand]]


class RunCheck(TypedDict):
    command: str
    ok: bool
    tail: NotRequired[str]  # a failed command's last lines, outside words: shown as text, never as Athena's
    #: A failed check, run again on the commit the run started from: true when it fails there too, so the
    #: agent did not break it; false when it passes there. Omitted when that is not known.
    already: NotRequired[bool]
    #: By the command's own words: whether a test ran. With false it tested nothing: one that passed had none
    #: to run, one that failed found none of the files it was given. Omitted when it says neither.
    tests: NotRequired[bool]
    #: It failed at first and passed when it was run again at once, in a swarm by itself: a test that leans on
    #: time or on chance.
    second: NotRequired[bool]
    #: What a failed command says has failed, by name, outside words. Omitted when it names none, or not all.
    failed: NotRequired[list[str]]
    #: Of `failed`: what did not fail before the agent started, in a check that failed there as well.
    anew: NotRequired[list[str]]
    #: Of a swarm's chapter: it passed on all the chapters together, and was not run on this one alone.
    whole: NotRequired[bool]


class RunChanged(TypedDict):
    files: int
    added: int
    removed: int


class RunUsed(TypedDict):
    """What an agent's program said it used. The cost is its own figure at API prices; a run on a plan is
    charged to the plan, not billed."""

    input_tokens: int
    output_tokens: int
    cost_usd: NotRequired[float]


class AgentRun(TypedDict):
    id: str
    goal: str  # a Goal's id
    agent: CodingAgent
    sandboxed: bool
    branch: str
    started: str
    ended: NotRequired[str]
    status: RunStatus
    summary: NotRequired[str]  # the agent's own last words
    committed: NotRequired[str]  # the commit Athena made of its work, short; shown above `summary`
    reason: NotRequired[str]  # why it failed or was stopped, in Athena's words
    reason_code: NotRequired[Phrase]
    checks: list[RunCheck]
    setup: NotRequired[list[RunCheck]]  # what ran before the agent; omitted when nothing was listed
    changed: NotRequired[RunChanged]
    #: The test files it deleted, at most 20 and then `…` for the rest; omitted when there are none.
    tests_gone: NotRequired[list[str]]
    used: NotRequired[RunUsed]
    card: NotRequired[str]  # its merge card, when one is filed (action `run_merge`)
    night: NotRequired[str]  # the night it was started in by itself (the date it began); omitted by day
    continues: NotRequired[str]  # the earlier run whose work it went on from
    #: The runs whose finished work it started from while they waited for the signature, the newest first.
    #: Those that still wait are signed before it.
    builds_on: NotRequired[list[str]]
    #: The runs that waited then and whose work it started without: it did not go together with the rest,
    #: or the checks had not passed on it since something under it was declined.
    left_out: NotRequired[list[str]]
    #: What each of several agents did that worked at once in its one copy (`run_hands`), before one of them
    #: went over the whole; omitted when a single agent did it.
    hands: NotRequired[list[str]]
    swarm: NotRequired[str]  # the swarm whose chapter it is; no single agent made it
    #: What the reviewer still holds against pieces of the chapter, each after the piece's name; its card
    #: says it before the signature. Omitted when there is nothing.
    objections: NotRequired[list[str]]
    #: What another reader said of the whole change before its card: `clean`, nothing to mend; `mended`, what
    #: it found went back to an agent, and then nothing more; `open`, it still holds what `objections` says.
    #: Omitted when nobody read it.
    reading: NotRequired[Literal["clean", "mended", "open"]]
    #: What a reader still held against this piece and all it builds on that waits, read as one change
    #: (ADR 0236). A later piece that mends it is read with them anew.
    held_together: NotRequired[str]
    #: The chapter's own name with `swarm`, since a swarm's chapters share one goal; else the goal's, once
    #: that is off the roadmap's list. Omitted otherwise.
    title: NotRequired[str]
    #: The declined runs whose work it was taken off, since it had been built on them; the checks have not
    #: seen the result, so its signature runs them.
    taken_off: NotRequired[list[str]]
    kept: NotRequired[bool]  # its branch still holds work that is not merged, so a new run can go on from it
    #: The repository's own settings (by key) and files (`hooks/pre-commit`) that something changed while it
    #: ran and Athena put back; omitted when nothing was.
    restored: NotRequired[list[str]]
    #: Its merge is signed, and setup and the checks run now on the merged result: its branch had moved on
    #: since the run started. Stopping the run stops that, and the card waits again.
    merging: NotRequired[bool]
    #: It went in by the person's standing word, not by a signature of its own (ADR 0213).
    by_word: NotRequired[bool]
    #: Although such a word is given, this one waits for a signature, and why.
    waits: NotRequired[str]
    waits_code: NotRequired[Phrase]
    #: It waits, and nothing moves it on until the person does something: they sign it, or settle why it waits
    #: (`runs/yours.py`). Omitted for one that Athena goes on with herself, and for one that does not wait.
    needs_you: NotRequired[bool]
    #: What they last came to there; `already`: that one fails on the branch alone too.
    merged_checks: NotRequired[list[RunCheck]]
    #: Built again on the person's version: the files whose changes of theirs its agent was told to keep.
    yours: NotRequired[list[str]]
    #: Lines of theirs that its work no longer holds all the same, at most 5; omitted when all are there.
    yours_gone: NotRequired[list[str]]


class Tonight(TypedDict):
    """What the night host would do with the roadmap as it stands, by the rule it starts runs with. Goal
    ids, in the order it would take them, at most the night's number of runs."""

    runs: list[str]  # started without a further word
    proposes: list[str]  # what she would take once the person approves it
    #: Why none of it would start as things stand (no agent chosen or found, no branch checked out), in
    #: plain words: what the person can put right before the night.
    problem: NotRequired[str]
    problem_code: NotRequired[Phrase]


#: Why nothing could run for a part of a night (ADR 0103, 0107). `slept`: the computer slept; `battery`: it
#: did, on battery; `put`: somebody had put it to sleep (the lid, the power button, Sleep in a menu);
#: `screen`: a program had switched the screen off, and it slept although she was keeping it awake; `kept`: it
#: slept although she was, and nothing says why; `stopped`: Athena was not running.
NightGapWhy = Literal["slept", "battery", "put", "screen", "kept", "stopped"]


class NightGap(TypedDict):
    """A time in which nothing could run. It may begin before the night, and end after it."""

    since: str
    until: str
    why: NightGapWhy


class NightReport(TypedDict):
    """The last night she could have worked in this project: what she started, or why nothing did."""

    night: str  # the date it began
    runs: list[str]  # AgentRun ids, in the order they started
    problem: NotRequired[str]  # why a run did not start, or came to nothing by no fault of its goal
    problem_code: NotRequired[Phrase]
    #: When nothing could run, the oldest first, with how many minutes of the night that took and how many
    #: the night had by its hours; all three omitted for a night that could be worked through.
    gaps: NotRequired[list[NightGap]]
    lost_min: NotRequired[int]
    night_min: NotRequired[int]


class ElsewhereRun(TypedDict):
    """A run another computer of the person made in the same project (ADR 0206): to read, not to act on.
    Its branch, its card and its stop are there."""

    device: str
    device_name: str
    run: AgentRun


class AgentRuns(TypedDict):
    """GET /spaces/{id}/runs, newest first."""

    runs: list[AgentRun]
    elsewhere: NotRequired[list[ElsewhereRun]]  # newest first; omitted when there are none
    tonight: NotRequired[Tonight]  # omitted for a project with no folder or no roadmap
    last_night: NotRequired[NightReport]  # omitted until a night had something to say


class RunStartBody(TypedDict):
    """POST /spaces/{id}/runs: run now; the top queued goal when `goal` is omitted."""

    goal: NotRequired[str]


class RunAnswer(TypedDict):
    """POST /spaces/{id}/runs and POST /runs/{id}/stop."""

    run: AgentRun


#: What gets a finished piece on when something of the person's stands in its way (ADR 0173). `keep_both`:
#: their file moves to a free name beside it; `take_piece`: theirs is kept in a version, then the piece's
#: stands; `again`: the piece is left out and built once more on their version; `pick_up`: one that was left
#: out waits for the signature again.
RunWay = Literal["keep_both", "take_piece", "again", "pick_up"]


class RunWayBody(TypedDict):
    """POST /runs/{id}/way."""

    way: RunWay


class Told(TypedDict):
    """What an act came to, in plain words."""

    said: str
    said_code: Phrase


#: How a version came to be: the first one, a piece that was put in, what the person changed by hand, going
#: back to an earlier one, or something another program wrote into the folder's history.
VersionKind = Literal["first", "piece", "kept", "back", "other"]


class Version(TypedDict):
    id: str
    #: Its number; omitted in a folder that had a history of its own before, where a number could lie.
    n: NotRequired[int]
    at: str
    kind: VersionKind
    by: Literal["you", "athena", "other"]
    title: NotRequired[str]  # a piece's goal, or what another program wrote as the reason
    files: NotRequired[list[str]]  # what the person changed, the first few
    more_files: NotRequired[int]  # and how many beside them
    back_to: NotRequired[int]  # the number it went back to
    back_to_at: NotRequired[str]  # when that one was made


class OwnChange(TypedDict):
    """What the person changed by hand since the newest version."""

    files: list[str]  # the first few
    n: int  # all of them


class LeftOut(TypedDict):
    """A finished piece the person left out: its work is still there to pick up."""

    run: str
    title: str
    at: str


class Versions(TypedDict):
    """GET and POST /spaces/{id}/versions, the newest first. The first is the one the folder shows."""

    versions: list[Version]
    more: NotRequired[bool]  # there are older ones than are listed
    own: NotRequired[OwnChange]
    #: Files that are never kept in a version (keys, a program's data, very large ones): the first few of
    #: those that are there and not kept. Going back does not touch them.
    never_kept: NotRequired[list[str]]
    #: Another program shows a different state of the folder (`state`), or is in the middle of changing it
    #: (`busy`): nothing is kept or put in until that is over.
    apart: NotRequired[Literal["state", "busy"]]
    left_out: list[LeftOut]
    told: NotRequired[Told]  # what the act just asked for came to


class VersionsBody(TypedDict):
    """POST /spaces/{id}/versions. `keep`: what the person changed becomes a version; `back`: to the version
    `to`, as a new one; `show`: the folder shows the project's main state again."""

    act: Literal["keep", "back", "show"]
    to: NotRequired[str]


class ChangedLines(TypedDict):
    at: int  # the line it stands at now
    was: list[str]
    now: list[str]


class FileChange(TypedDict):
    path: str
    how: Literal["new", "gone", "changed"]
    parts: list[ChangedLines]
    #: More changed than is shown, or it is no text (a picture), or its name says that it holds a key.
    unshown: NotRequired[Literal["more", "no_text", "key"]]


class VersionChanges(TypedDict):
    """GET /spaces/{id}/versions/{version}/changes: what a version changed against the one before. `version`
    may also be `own` (what the person changed since the newest) or a waiting run's id (what it brings)."""

    files: list[FileChange]
    more: NotRequired[int]  # files beside them


class VersionFile(TypedDict):
    path: str
    kind: Literal["page", "text", "picture", "other"]
    size: int


class VersionLook(TypedDict):
    """GET /spaces/{id}/versions/{version}: the files of a version, or of a waiting run. Reading changes
    nothing in the folder."""

    files: list[VersionFile]
    more: NotRequired[int]


class VersionFileText(TypedDict):
    """GET /spaces/{id}/versions/{version}/file?path=: one file as it was."""

    path: str
    text: NotRequired[str]
    cut: NotRequired[bool]  # only its beginning is here
    data: NotRequired[str]  # a picture, as a data address

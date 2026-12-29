"""A question put to the strongest model of each maker the person has switched on. They advise; she builds.

`ConsultSurface`, `ConsultSeat`, `ConsultSaid`, `Consult` and `Consults` are what the build brief fixed; each
field and type added since says so."""

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import EngineId, Phrase
from athena.contracts.engines import KeyProvider

ConsultSurface = Literal["interview", "lab"]
ConsultState = Literal["asking", "done", "stopped"]

CONSULT_WORDS_MAX = 600  # the person's own question to the others
#: What a seat picks when none of the answers is right.
CONSULT_NONE = "none"


class ConsultSeat(TypedDict):
    engine: EngineId
    model: str
    effort: NotRequired[str]  # how hard it is asked to think, where its program takes that
    can: bool
    why_code: NotRequired[Phrase]  # why it cannot be asked now
    maker: KeyProvider  # added: whose model it is; the window names it (GPT, Claude, Muse)
    on: bool  # added: the person switched this maker on
    same: NotRequired[Literal[True]]  # added: the maker Athena thinks with here, so never counted in `agree`
    note_code: NotRequired[Phrase]  # added: what to know before it is asked (its plan is nearly used up)


class ConsultSaid(TypedDict):
    seat: ConsultSeat
    state: Literal["asked", "said", "failed", "stopped"]
    picks: NotRequired[str]  # an option's id, or CONSULT_NONE; the first one where several may be chosen
    all_picks: NotRequired[list[str]]  # added: every option it chose, on a question that takes several
    because: NotRequired[str]
    new_option: NotRequired[str]
    warns: NotRequired[str]
    came_of_it: NotRequired[Literal["taken", "left"]]
    cost_usd: NotRequired[float]
    why_code: NotRequired[Phrase]  # added: why it failed
    ms: NotRequired[int]  # added: how long it took


class ConsultOption(TypedDict):
    """Added: one answer as the others were shown it, so a question changed since can still be read."""

    id: str
    label: str


class Consult(TypedDict):
    id: str
    space_id: str
    surface: ConsultSurface
    ref: str
    question: str
    state: ConsultState
    sent: str  # every word that left
    said: list[ConsultSaid]
    agree: dict[str, int]  # an option's id: how many independent seats chose it; counted by code
    started: str
    simulated: bool
    options: list[ConsultOption]  # added
    own: NotRequired[str]  # added: the person's own question, when they typed one
    earlier: NotRequired[Literal[True]]  # added: the question was changed after they were asked


#: Which seats there are and why the button is off, before anybody presses it.
class Consults(TypedDict):
    seats: list[ConsultSeat]
    off_code: NotRequired[Phrase]
    consults: list[Consult]  # the newest first
    would_send: NotRequired[str]  # added: the exact words a press would send now


class ConsultAskBody(TypedDict):
    """POST /consults. `question` is only what the person typed as a question of their own; everything else is
    read by the daemon from `ref`."""

    surface: ConsultSurface
    ref: str  # interview: `<build-up id>:<question id>`; lab: `<space id>:<ask id>`
    question: NotRequired[str]  # at most CONSULT_WORDS_MAX


class ConsultTakeBody(TypedDict):
    """POST /consults/{id}/take: the person took a seat's own answer into their words, or left it."""

    seat: EngineId
    took: bool


class ConsultMaker(TypedDict):
    """Added: one maker in Settings and on the sheet of the first press: what was found here, and what the
    person allowed."""

    maker: KeyProvider
    on: bool
    since: NotRequired[str]  # the day the person allowed it
    engine: EngineId  # the way it is, or would be, asked
    model: str
    effort: NotRequired[str]
    plan: bool  # on the person's plan; false: their key, billed for each call
    ready: bool
    why_code: NotRequired[Phrase]  # why it is not
    note_code: NotRequired[Phrase]  # ready as far as can be told: what its program does not say
    command: NotRequired[str]  # the one command that installs its program or signs it in
    models: NotRequired[list[str]]  # what else of this maker's may be asked; in Settings alone
    efforts: NotRequired[list[str]]
    taken: int  # answers of its own the person took, and left
    left: int


class ConsultMakers(TypedDict):
    makers: list[ConsultMaker]
    off_code: NotRequired[Phrase]


class ConsultMakerBody(TypedDict):
    """POST /consult/makers/{maker}. `on: true` is the person's consent, kept with its day. An empty `model`
    or `effort` goes back to Athena's own choice: the strongest, as hard as it can think."""

    on: NotRequired[bool]
    model: NotRequired[str]
    effort: NotRequired[str]

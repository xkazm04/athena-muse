"""A question put to the strongest model of each maker the person has switched on. They advise; she builds."""

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import EngineId, Phrase

ConsultSurface = Literal["interview", "lab"]


class ConsultSeat(TypedDict):
    engine: EngineId
    model: str
    effort: NotRequired[str]
    can: bool
    why_code: NotRequired[Phrase]


class ConsultSaid(TypedDict):
    seat: ConsultSeat
    state: Literal["asked", "said", "failed", "stopped"]
    picks: NotRequired[str]
    because: NotRequired[str]
    new_option: NotRequired[str]
    warns: NotRequired[str]
    came_of_it: NotRequired[Literal["taken", "left"]]
    cost_usd: NotRequired[float]


class Consult(TypedDict):
    id: str
    space_id: str
    surface: ConsultSurface
    ref: str
    question: str
    state: Literal["asking", "done", "stopped"]
    sent: str  # every word that left
    said: list[ConsultSaid]
    agree: dict[str, int]
    started: str
    simulated: bool


#: Which seats there are and why the button is off, before anybody presses it.
class Consults(TypedDict):
    seats: list[ConsultSeat]
    off_code: NotRequired[Phrase]
    consults: list[Consult]

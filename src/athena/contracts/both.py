"""Group `both`: one project kept on several computers of one person (ADR 0206)."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase
from athena.contracts.projects import AgentCommand, CodingAgent, Containment, NightAutonomy

#: Where the copy on another computer stands, as this one knows it. `offered`: nobody has answered there yet;
#: `declined`: the person said no there; `in_step`: both had the same when they last spoke; `catching_up`:
#: one still lacks something; `away`: it cannot be reached; `ended`: it keeps its copy for itself now;
#: `refused`: it no longer knows this computer, or does not let it in; `clock`: its clock is a day or more
#: off.
BothState = Literal["offered", "declined", "in_step", "catching_up", "away", "ended", "refused", "clock"]


class BothDevice(TypedDict):
    device: str
    name: str
    state: BothState
    heard: NotRequired[str]  # when both last had the same; omitted while they never had


class BothCandidate(TypedDict):
    """A connected computer the project is not on yet."""

    device: str
    name: str
    #: Why it cannot be offered there, in plain words; omitted when it can.
    reason: NotRequired[str]
    reason_code: NotRequired[Phrase]


class BothView(TypedDict):
    """GET /spaces/{id}/both, and what each act on it answers."""

    space_id: str
    on: bool  # it is on another computer too, or offered to one
    devices: list[BothDevice]
    others: list[BothCandidate]
    #: The computer that does what nobody asked for by hand: routines and the nights. Omitted while `on` is
    #: false.
    charge: NotRequired[str]  # a device id; this computer's own is `here`
    charge_name: NotRequired[str]
    here: str  # this computer's device id
    #: It has a folder on another computer and none here yet: one can be named (`/both/folder`). Omitted when
    #: not.
    folder_missing: NotRequired[bool]
    kept: int  # how many earlier versions were kept because the same thing was changed on both
    #: Why the project as a whole cannot be put on another computer; omitted when it can.
    reason: NotRequired[str]
    reason_code: NotRequired[Phrase]


class BothOfferBody(TypedDict):
    """POST /spaces/{id}/both: offer it to a connected computer."""

    device: str


class BothWay(TypedDict):
    """How runs work in the project on the computer that offers it. Shown on the other one and agreed there by
    a person, never taken over by itself: these are commands. That runs without a sandbox were agreed to does
    not cross."""

    autonomy: NightAutonomy
    containment: Containment
    agents: list[CodingAgent]
    checks: list[str]
    setup: list[str]
    may_run: NotRequired[list[AgentCommand]]  # what an agent may run besides; omitted when there is none


class BothOffer(TypedDict):
    """A project another computer of the person offers this one."""

    space_id: str
    device: str
    device_name: str
    name: str
    brief: str
    repo: NotRequired[str]  # the first commit of its folder; omitted when it has no folder
    folder_name: NotRequired[str]  # what the folder is called there
    #: Folders here with the same first commit, the likeliest first. Asked with `?look=1` alone.
    found: NotRequired[list[str]]
    way: NotRequired[BothWay]
    digest: str  # of `way`: the yes names what was read


class BothOffers(TypedDict):
    """GET /both/offers"""

    offers: list[BothOffer]


class BothTakeBody(TypedDict):
    """POST /both/offers/{id}/take. Without `path` it is taken without a folder, and one can be named
    later."""

    device: str
    path: NotRequired[str]
    #: The `digest` read, when the person agrees to work here in the same way; omitted: no command is taken
    #: over.
    way: NotRequired[str]


class BothDeclineBody(TypedDict):
    device: str


class BothFolderBody(TypedDict):
    """POST /spaces/{id}/both/folder: the project's folder on this computer."""

    path: str


class BothKept(TypedDict):
    """An earlier version that gave way because the same thing was changed on two computers."""

    id: str
    what: str  # the item's kind: goal, priority, record, memory, space ...
    title: str  # a few words of it
    text: str  # what it said
    device_name: str  # where that version was written
    at: str


class BothKeptList(TypedDict):
    """GET /spaces/{id}/both/kept, newest first, 100 at most."""

    kept: list[BothKept]

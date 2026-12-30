"""What Athena is on in each lab now (ADR 0101): the calls under way, and how her tools did lately, in
memory for the daemon's life.

At most one call of each kind runs for a lab. A call that was ended (`stop`, or an undo that took the design
it was written for) is no longer on the desk, and what it brings after that is not taken: an engine over HTTP
finishes its call all the same. After a Stop the lab rests until the person does something.

A look-up and a picture follow from what the other calls bring, so one of them that is about to end looks
again when another call ended meanwhile. A picture begins only while nothing else is under way."""

from __future__ import annotations

import threading
from collections.abc import Collection
from dataclasses import dataclass, field

from athena.clock import mint, now_iso
from athena.codes import Said
from athena.contracts import LabDoing, LabDoingWhat
from athena.engine.cli import Stop

DOING_PREFIX = "d_"
#: What a window names first when several run: what the person waits for.
_FIRST: tuple[LabDoingWhat, ...] = (
    "words",
    "sheet",
    "asks",
    "map",
    "reach",
    "beside",
    "drafts",
    "lookup",
    "picture",
)
_BEHIND: frozenset[LabDoingWhat] = frozenset({"lookup", "picture"})
#: A tool that failed this many times in a row is not used until the person comes back to a lab.
FAILS_MAX = 3
#: How often one picture is tried in all.
TRIES_MAX = 3


@dataclass(eq=False)
class Call:
    doing: LabDoing
    cancel: Stop = field(default_factory=Stop)


@dataclass
class Tool:
    """One searcher or drawer, by how it did lately."""

    fails: int = 0  # in a row
    why: Said | None = None  # it does not work, until `again`
    waits: Said | None = None  # its plan is nearly used up

    @property
    def off(self) -> Said | None:
        return self.why or self.waits

    def worked(self) -> None:
        self.fails, self.why = 0, None

    def failed(self, why: Said, *, stands: bool) -> None:
        self.fails += 1
        if stands or self.fails >= FAILS_MAX:
            self.why = why

    def again(self) -> None:
        """One more try for a tool that was given up."""
        if self.why is not None:
            self.fails, self.why = FAILS_MAX - 1, None


class Desk:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._calls: dict[str, dict[LabDoingWhat, Call]] = {}
        self._resting: set[str] = set()
        self._moves: dict[str, int] = {}
        self._ends: dict[str, int] = {}
        self._tools: dict[str, Tool] = {}
        self._tries: dict[tuple[str, ...], int] = {}

    def moved(self, space_id: str) -> None:
        """The person did something: a rest is over, and a call that ends now looks once more what is
        needed (`end`)."""
        with self._lock:
            self._resting.discard(space_id)
            self._moves[space_id] = self._moves.get(space_id, 0) + 1

    def moves(self, space_id: str, what: LabDoingWhat) -> int:
        """Counts what a call of this kind has to look again for."""
        with self._lock:
            return self._count(space_id, what)

    def _count(self, space_id: str, what: LabDoingWhat) -> int:
        return self._moves.get(space_id, 0) + (self._ends.get(space_id, 0) if what in _BEHIND else 0)

    def rest(self, space_id: str) -> None:
        """Ends every call of the lab, and none starts until the person does something."""
        self.cancel(space_id, _FIRST)
        with self._lock:
            self._resting.add(space_id)

    def cancel(self, space_id: str, kinds: Collection[LabDoingWhat], why: Said | None = None) -> None:
        """Ends the lab's calls of these kinds, now. `why`: what each says it ended with, on the ledger too;
        None when the person stopped them."""
        with self._lock:
            calls = self._calls.get(space_id, {})
            ended = [calls.pop(what) for what in kinds if what in calls]
            if not calls:
                self._calls.pop(space_id, None)
        for call in ended:
            call.cancel.why = why
            call.cancel.set()

    def begin(self, space_id: str, what: LabDoingWhat) -> Call | None:
        """A call of this kind, now under way; None while one is, or while the lab rests."""
        with self._lock:
            calls = self._calls.get(space_id, {})
            if space_id in self._resting or what in calls or (what == "picture" and calls):
                return None
            call = Call({"id": mint(DOING_PREFIX), "what": what, "since": now_iso()})
            self._calls.setdefault(space_id, {})[what] = call
            return call

    def on(self, space_id: str, call: Call) -> bool:
        """Whether the call is still wanted."""
        with self._lock:
            return self._calls.get(space_id, {}).get(call.doing["what"]) is call

    def about(self, call: Call, about: str | None) -> bool:
        """The area it is about, when it is one, or what is looked up; whether that is news."""
        with self._lock:
            if call.doing.get("about") == about:
                return False
            call.doing.pop("about", None)
            if about:
                call.doing["about"] = about
            return True

    def give_way(self, space_id: str, call: Call) -> bool:
        """Takes the call off the desk when another is under way: whether it did. The other one's end
        begins it again."""
        with self._lock:
            calls = self._calls.get(space_id, {})
            if calls.get(call.doing["what"]) is not call or len(calls) == 1:
                return False
            del calls[call.doing["what"]]
            return True

    def end(self, space_id: str, call: Call, seen: int | None = None) -> bool:
        """The call leaves the desk. False, and it stays, when something it has to look at happened since
        `seen`: what it was told is then old, and nobody else looks, since it is under way."""
        what = call.doing["what"]
        with self._lock:
            calls = self._calls.get(space_id, {})
            if calls.get(what) is not call:
                return True
            if seen is not None and self._count(space_id, what) != seen:
                return False
            del calls[what]
            if not calls:
                del self._calls[space_id]
            if what != "picture":
                self._ends[space_id] = self._ends.get(space_id, 0) + 1
            return True

    def doing(self, space_id: str) -> list[LabDoing]:
        with self._lock:
            calls = self._calls.get(space_id, {})
            return [calls[what].doing.copy() for what in _FIRST if what in calls]

    # her tools

    def tool(self, name: str) -> Tool:
        """How the searcher or the drawer of this name did lately, the same for every lab."""
        with self._lock:
            return self._tools.setdefault(name, Tool())

    def again(self) -> None:
        """The person came back to a lab, or changed a setting: what was given up may be tried once more."""
        with self._lock:
            for tool in self._tools.values():
                tool.again()

    def tried(self, *what: str) -> None:
        """One more try of this one thing went wrong."""
        with self._lock:
            self._tries[what] = self._tries.get(what, 0) + 1

    def worn(self, *what: str) -> bool:
        """Whether this one thing was tried often enough."""
        with self._lock:
            return self._tries.get(what, 0) >= TRIES_MAX

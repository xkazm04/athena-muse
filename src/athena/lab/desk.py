"""What Athena is on in each lab now (ADR NEXT-a): the calls under way, in memory for the daemon's life.

At most one call of each kind runs for a lab. A call that was ended (`stop`, or an undo that took the design
it was written for) is no longer on the desk, and what it brings after that is not taken: an engine over HTTP
finishes its call all the same. After a Stop the lab rests until the person does something."""

from __future__ import annotations

import threading
from dataclasses import dataclass, field

from athena.clock import mint, now_iso
from athena.contracts import LabDoing, LabDoingWhat

DOING_PREFIX = "d_"
#: What a window names first when several run: what the person waits for.
_FIRST: tuple[LabDoingWhat, ...] = ("words", "asks", "drafts")


@dataclass(eq=False)
class Call:
    doing: LabDoing
    cancel: threading.Event = field(default_factory=threading.Event)


class Desk:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._calls: dict[str, dict[LabDoingWhat, Call]] = {}
        self._resting: set[str] = set()
        self._moves: dict[str, int] = {}

    def moved(self, space_id: str) -> None:
        """The person did something: a rest is over, and a call that ends now looks once more what is
        needed (`end`)."""
        with self._lock:
            self._resting.discard(space_id)
            self._moves[space_id] = self._moves.get(space_id, 0) + 1

    def moves(self, space_id: str) -> int:
        with self._lock:
            return self._moves.get(space_id, 0)

    def rest(self, space_id: str) -> None:
        """Ends every call of the lab, and none starts until the person does something."""
        self.cancel(space_id)
        with self._lock:
            self._resting.add(space_id)

    def cancel(self, space_id: str) -> None:
        """Ends every call of the lab, now."""
        with self._lock:
            calls = self._calls.pop(space_id, {})
        for call in calls.values():
            call.cancel.set()

    def begin(self, space_id: str, what: LabDoingWhat) -> Call | None:
        """A call of this kind, now under way; None while one is, or while the lab rests."""
        with self._lock:
            if space_id in self._resting or what in self._calls.get(space_id, {}):
                return None
            call = Call({"id": mint(DOING_PREFIX), "what": what, "since": now_iso()})
            self._calls.setdefault(space_id, {})[what] = call
            return call

    def on(self, space_id: str, call: Call) -> bool:
        """Whether the call is still wanted."""
        with self._lock:
            return self._calls.get(space_id, {}).get(call.doing["what"]) is call

    def about(self, call: Call, about: str | None) -> bool:
        """The area it is about, when it is one; whether that is news."""
        with self._lock:
            if call.doing.get("about") == about:
                return False
            call.doing.pop("about", None)
            if about:
                call.doing["about"] = about
            return True

    def end(self, space_id: str, call: Call, seen: int | None = None) -> bool:
        """The call leaves the desk. False, and it stays, when the person moved since `seen`: what it was
        told is then old, and nobody else looks, since it is under way."""
        with self._lock:
            calls = self._calls.get(space_id, {})
            if calls.get(call.doing["what"]) is not call:
                return True
            if seen is not None and self._moves.get(space_id, 0) != seen:
                return False
            del calls[call.doing["what"]]
            if not calls:
                del self._calls[space_id]
            return True

    def doing(self, space_id: str) -> list[LabDoing]:
        with self._lock:
            calls = self._calls.get(space_id, {})
            return [calls[what].doing.copy() for what in _FIRST if what in calls]

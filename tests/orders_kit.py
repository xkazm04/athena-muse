"""Every order of events, up to a set length, on the code itself.

A test that names its order finds what somebody thought of, and a seeded world finds what the dice came to.
`explore` leaves nothing out: from the first state it tries every event that can happen, then every event
after each of those, and looks at the rules after each one. It goes breadth first, so the first break it
finds is one of the shortest there is. A state met before is not walked again.

It says how much it saw, and never more: `whole` when no state was left to walk, `cut` when the depth or the
most states ended it. A cut walk found nothing as far as it went, which is no proof. `planted` turns the
question round: a rule that never failed says little, so a bug put in on purpose has to break the rule meant
for it."""

from __future__ import annotations

from collections import Counter, deque
from collections.abc import Callable, Hashable, Iterable, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal, Protocol


class Broken(AssertionError):
    """A rule does not hold. `rule` is its short name, `words` what was seen."""

    def __init__(self, rule: str, words: str = "") -> None:
        super().__init__(f"{rule}: {words}" if words else rule)
        self.rule = rule
        self.words = words


class World(Protocol):
    """What is explored: the code under test, and what may happen to it."""

    def events(self) -> Sequence[str]:
        """What can happen now, in words, always in the same order for the same state."""

    def do(self, event: str) -> None:
        """Lets it happen. What the person would be told (a refusal in words) is no error; anything raised
        is a break."""

    def check(self) -> None:
        """Raises `Broken` for a rule that does not hold now."""

    def key(self) -> Hashable:
        """What tells this state from another. Two states with one key must have the same future: leave out
        a time or an id, never something an event or a rule reads."""

    def save(self) -> Any:
        """The state as it is, to come back to."""

    def load(self, saved: Any) -> None:
        """Back to a saved state, which may be loaded many times."""

    def met(self) -> Iterable[str]:
        """The named situations this state is one of (`Found.reached`)."""


@dataclass
class Found:
    """What a walk came to."""

    verdict: Literal["whole", "cut", "broken"]
    states: int  # different ones met, the first included
    events: int  # events tried
    depth: int  # the longest order walked
    left: int = 0  # states met and not walked on from, when it was cut
    order: tuple[str, ...] = ()  # the events up to the break
    rule: str = ""
    words: str = ""
    reached: Counter[str] = field(default_factory=Counter)

    def __str__(self) -> str:
        seen = f"{self.states} states, {self.events} events tried, orders of up to {self.depth}"
        if self.verdict == "broken":
            steps = "\n".join(f"  {n}. {event}" for n, event in enumerate(self.order, 1))
            return f"{self.rule} does not hold: {self.words}\n{steps or '  (at the start)'}\n({seen})"
        if self.verdict == "cut":
            return f"nothing broke as far as it went: {seen}; {self.left} states were left"
        return f"every order was walked: {seen}"


def explore(world: World, *, depth: int, most: int = 100_000) -> Found:
    """Walks `world` from the state it is in: orders of up to `depth` events, and up to `most` states."""
    reached: Counter[str] = Counter()
    tried = longest = 0

    def look() -> Broken | None:
        try:
            world.check()
        except Broken as e:
            return e
        reached.update(set(world.met()))
        return None

    def broken(why: Broken, order: tuple[str, ...]) -> Found:
        return Found("broken", len(seen), tried, len(order), 0, order, why.rule, why.words, reached)

    seen = {world.key()}
    if (why := look()) is not None:
        return broken(why, ())
    waiting: deque[tuple[Any, tuple[str, ...]]] = deque([(world.save(), ())])
    while waiting:
        saved, order = waiting[0]
        world.load(saved)
        can = tuple(world.events())
        if can and (len(order) >= depth or len(seen) >= most):
            left = sum(1 for _ in _that_go_on(world, waiting))
            return Found("cut", len(seen), tried, longest, left, reached=reached)
        waiting.popleft()
        for n, event in enumerate(can):
            if n:
                world.load(saved)
            tried += 1
            now = (*order, event)
            longest = max(longest, len(now))
            try:
                world.do(event)
            except Broken as e:
                return broken(e, now)
            except Exception as e:
                return broken(Broken("no event breaks the code", f"{type(e).__name__}: {e}"), now)
            why = look()
            key = world.key()
            fresh = key not in seen
            seen.add(key)
            if why is not None:
                return broken(why, now)
            if fresh:
                waiting.append((world.save(), now))
    return Found("whole", len(seen), tried, longest, reached=reached)


def _that_go_on(world: World, waiting: Iterable[tuple[Any, tuple[str, ...]]]) -> Iterable[Any]:
    for saved, _ in waiting:
        world.load(saved)
        if world.events():
            yield saved


def replay(world: World, order: Iterable[str]) -> None:
    """Plays one order, the rules looked at after each event: a break that was found, kept as a test."""
    world.check()
    for event in order:
        can = world.events()
        assert event in can, f"{event!r} cannot happen here, only {list(can)}"
        world.do(event)
        world.check()


def held(found: Found, *reached: str) -> Found:
    """Asserts that no rule broke and that each situation named in `reached` was met at least once: a walk
    that never came to the case it is for would pass whatever the code does."""
    assert found.verdict != "broken", str(found)
    never = [name for name in reached if not found.reached[name]]
    assert not never, f"never met: {', '.join(never)} ({found})"
    return found


def planted(name: str, walk: Callable[[], Found], rule: str) -> Found:
    """Asserts that a bug put in on purpose breaks `rule`, and no other one first."""
    found = walk()
    assert found.verdict == "broken", f"{name} was not caught: {found}"
    assert found.rule == rule, f"{name} broke another rule than {rule!r}: {found}"
    return found

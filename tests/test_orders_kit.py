"""The explorer itself (`orders_kit`): on a tank with a tap, small enough to count by hand."""

from __future__ import annotations

import pytest

from orders_kit import Broken, explore, held, planted, replay


class Tank:
    """Holds up to `size`; `fill` past it is refused unless `leaky`, which is the planted bug."""

    def __init__(self, size: int = 3, *, leaky: bool = False) -> None:
        self.size, self.leaky, self.level = size, leaky, 0

    def events(self) -> list[str]:
        return ["fill", "empty"]

    def do(self, event: str) -> None:
        if event == "empty":
            self.level = 0
        elif self.level < self.size or self.leaky:
            self.level += 1

    def check(self) -> None:
        if self.level > self.size:
            raise Broken("it never runs over", f"{self.level} in {self.size}")

    def key(self) -> int:
        return self.level

    def save(self) -> int:
        return self.level

    def load(self, saved: int) -> None:
        self.level = saved

    def met(self) -> list[str]:
        return ["full"] if self.level == self.size else []


def test_a_walk_that_leaves_nothing_is_whole() -> None:
    found = held(explore(Tank(), depth=10), "full")
    assert (found.verdict, found.states, found.events, found.left) == ("whole", 4, 8, 0)


def test_a_walk_as_deep_as_its_last_new_state_is_not_whole_until_its_events_were_tried() -> None:
    found = explore(Tank(), depth=3)
    assert (found.verdict, found.states, found.left) == ("cut", 4, 1)
    assert "nothing broke as far as it went" in str(found)


def test_the_most_states_cut_it_too() -> None:
    assert explore(Tank(50), depth=100, most=10).verdict == "cut"


def test_the_break_found_is_a_shortest_one_and_is_told_in_order() -> None:
    found = planted("a leak", lambda: explore(Tank(leaky=True), depth=10), "it never runs over")
    assert found.order == ("fill",) * 4
    assert "  4. fill" in str(found)
    with pytest.raises(Broken):
        replay(Tank(leaky=True), found.order)
    replay(Tank(), found.order)


def test_a_bug_not_caught_or_caught_by_another_rule_fails() -> None:
    with pytest.raises(AssertionError, match="was not caught"):
        planted("no leak", lambda: explore(Tank(), depth=10), "it never runs over")
    with pytest.raises(AssertionError, match="broke another rule"):
        planted("a leak", lambda: explore(Tank(leaky=True), depth=10), "it is never dry")


def test_a_case_never_met_fails_a_walk_that_broke_nothing() -> None:
    with pytest.raises(AssertionError, match="never met: full"):
        held(explore(Tank(), depth=2), "full")


def test_an_event_that_raises_is_a_break() -> None:
    class Bad(Tank):
        def do(self, event: str) -> None:
            raise ValueError("no")

    found = explore(Bad(), depth=2)
    assert (found.verdict, found.order, found.words) == ("broken", ("fill",), "ValueError: no")

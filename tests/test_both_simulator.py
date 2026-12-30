"""Worlds of two or three computers with one project on all of them (`both_kit`): changes, removals, calls
lost on the way there or back, a process that starts again, a computer put back from a backup, clocks that
disagree. Then the wire works, and what must hold is checked. A seed that fails fails the same way every time:
``ATHENA_BOTH_SEEDS=5000:5200`` plays others. ``test_both_planted`` shows that it would notice a fault."""

from __future__ import annotations

import os
from collections import Counter

import pytest

from athena.both import sync
from both_kit import SITUATIONS, World

FIRST, LAST = (int(n) for n in os.environ.get("ATHENA_BOTH_SEEDS", "0:24").split(":"))


@pytest.fixture(autouse=True)
def read_again_at_once(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sync, "AGAIN_S", 0.0)


@pytest.mark.parametrize("seed", range(FIRST, LAST))
def test_every_copy_comes_to_hold_the_same(seed: int) -> None:
    World(seed).story()


def test_the_worlds_meet_every_named_situation() -> None:
    met: Counter[str] = Counter()
    for seed in range(8):
        world = World(seed)
        world.story()
        met += world.met
    assert [name for name in SITUATIONS if not met[name]] == []

"""Many people, everything that goes wrong between them, and one question: do their copies end up the
same (ADR 0070)?

Each seed plays a few hundred random acts on three to five whole Athenas (``people_world_kit``): writing,
revising someone else's record, removing, sharing files; direct exchanges cut off half way; bundles lost, read
twice, read late or in the wrong order; the same parcel by two ways at once; a crash inside the door; a
computer put back from a backup; people leaving, being removed and coming back. Then the network works, and
what must hold is checked. A seed that fails fails the same way every time:
``ATHENA_PEOPLE_SEEDS=5000:5200`` runs others. ``test_people_planted`` shows that it would notice a bug."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

import people_world_kit as kit
from people_world_kit import World

DEFAULT = "0:12"

#: Which of the default seeds has to meet which situation: the one that met it most often (28 Dec 2026). Each
#: seed answers for its own, so it holds however the seeds are dealt to processes. A change of the protocol or
#: of the acts can turn a seed into another story: when one no longer meets its own, its test says so, and
#: what the others met is in their output (``-rP``).
MEETS = {
    0: (kit.RESTORED, kit.LOST, kit.REMOVED, kit.CAME_BACK, kit.REMOVAL_BACK),
    3: (kit.FILE_GOT, kit.REFUSED, kit.NOT_KNOWN_YET),
    4: (kit.READ_TWICE, kit.READ_LATE, kit.OUT_OF_ORDER, kit.FILLED, kit.GAP_CLOSED),
    5: (kit.CUT_OFF, kit.ONE_NUMBER, kit.WELCOME_BACK),
    7: (kit.TWO_WAYS_YES, kit.TWO_WAYS_WELCOME),
    10: (kit.CRASHED, kit.TWO_WAYS),
}


def seeds(asked: str) -> list[int]:
    first, _, last = asked.partition(":")
    return list(range(int(first), int(last)))


@pytest.mark.parametrize("seed", seeds(os.environ.get("ATHENA_PEOPLE_SEEDS", DEFAULT)))
def test_every_copy_comes_to_hold_the_same(
    seed: int, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    world = World(seed, tmp_path, monkeypatch)
    try:
        world.story()
    finally:
        world.close()
    print(f"seed {seed} met", dict(world.met.most_common()))
    never = [name for name in MEETS.get(seed, ()) if not world.met[name]]
    assert not never, f"seed {seed} no longer meets: {', '.join(never)}. Find another seed that does"


def test_every_situation_is_some_seeds_to_meet() -> None:
    dealt = {name for names in MEETS.values() for name in names}
    assert not set(kit.SITUATIONS) - dealt, "no default seed answers for these"
    assert set(MEETS) <= set(seeds(DEFAULT))

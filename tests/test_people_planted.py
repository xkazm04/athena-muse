"""Would the simulator notice (``test_people_simulator``)? Each bug here is a mistake the people protocol did
have or could have, put in for one test, and each must break the rule meant for it. A crash of the harness is
no ``Broken``, so it is not taken for a find.

A bug is planted by taking the function's own source and changing the line that matters. Once that line is
written otherwise the planting fails, instead of planting nothing. Each is played at a default seed that finds
it soon; ``of 12`` is how many of the default seeds do (28 Dec 2026)."""

from __future__ import annotations
import __future__

import inspect
from collections.abc import Callable
from pathlib import Path
from types import ModuleType
from typing import NamedTuple

import pytest

from athena.people import inbound, items, links, members, roster, sync
from orders_kit import Broken
from people_world_kit import (
    DOOR,
    EARLY,
    HONEST,
    NO_LEAK,
    NOTHING_WAITS,
    ONE_CARD,
    ONE_VERDICT,
    SAME,
    SAME_LOG,
    SAME_PEOPLE,
    STAYS_OUT,
    World,
)

Plant = Callable[[pytest.MonkeyPatch], None]


def plant(monkeypatch: pytest.MonkeyPatch, module: ModuleType, name: str, right: str, wrong: str) -> None:
    source = inspect.getsource(getattr(module, name))
    assert source.count(right) == 1, f"{module.__name__}.{name} has changed: plant this bug anew"
    made: dict[str, object] = {}
    planted = source.replace(right, wrong)
    exec(  # with the module's own names, and annotations left unread as they are there
        compile(planted, str(module.__file__), "exec", __future__.annotations.compiler_flag),
        module.__dict__,
        made,
    )
    monkeypatch.setattr(module, name, made[name])


def welcome_read_outside(monkeypatch: pytest.MonkeyPatch) -> None:
    """7f3f53a5 undone, for the project: whether it is there is read before the transaction that makes it."""
    plant(
        monkeypatch,
        inbound,
        "_from_owner",
        "with store.tx():  # the same word may be coming by another way: one of the two makes the project\n"
        "            row = roster.project(store, share_id)\n",
        "if True:\n",
    )


def yes_read_outside(monkeypatch: pytest.MonkeyPatch) -> None:
    """7f3f53a5 undone, for the person who waits: whether they are known is read before they are written."""
    plant(monkeypatch, members, "on_accept", "with daemon.store.tx():", "if True:")


def let_back_in(monkeypatch: pytest.MonkeyPatch) -> None:
    """The bug of 21 Dec 2026 (ADR 0070, point 9): an owner put back from a backup hears a forgotten welcome
    as anyone does, and it lets in again somebody removed since."""
    plant(
        monkeypatch,
        roster,
        "on_welcome",
        "        return _returned(store, share_id, me, body, rank)\n",
        "        pass\n",
    )


def dropped_ahead(monkeypatch: pytest.MonkeyPatch) -> None:
    """A record that comes before the one it needs is dropped, not held."""
    plant(
        monkeypatch,
        inbound,
        "_one",
        'if log.hold(store, env, refused=env["id"] in refused, until=until):\n'
        "            done.held += 1\n        return",
        "return",
    )


def clock_alone(monkeypatch: pytest.MonkeyPatch) -> None:
    """Of two versions written without knowing of each other, the one read first stands. Easy to write: the
    clock looks like the whole rule, and one computer alone never shows the difference."""
    plant(
        monkeypatch,
        items,
        "stands_over",
        "(clock, author, envelope_id) > (held.clock, held.author, held.envelope_id)",
        "clock > held.clock",
    )


def numbers_alone(monkeypatch: pytest.MonkeyPatch) -> None:
    """Two copies compare how far they have an author, not what they have. Enough until a computer put back
    from a backup writes other envelopes under numbers it used before."""
    plant(
        monkeypatch,
        links,
        "says",
        "fork = top <= here and log.ids_to(store, share_id, author, top) != ids",
        "fork = False",
    )


def anyone_known(monkeypatch: pytest.MonkeyPatch) -> None:
    """The owner sends to whoever is on the roster, which keeps those who are out too. Once they
    know, their Athena drops it unread, so what was sent is looked at and not only what they keep."""
    plant(
        monkeypatch,
        sync,
        "_part",
        'roster.my_state(store, str(row["share_id"]), peer) == "active"',
        'roster.my_state(store, str(row["share_id"]), peer) != "pending"',
    )


def stranger_judged(monkeypatch: pytest.MonkeyPatch) -> None:
    """The owner refuses for good a change to a record of someone whose welcome a backup cost them."""
    plant(
        monkeypatch,
        inbound,
        "_one",
        "        log.hold(store, env, refused=False, until=until)\n",
        "        _settle(copy, env, True, done)\n",
    )


def removal_kept_quiet(monkeypatch: pytest.MonkeyPatch) -> None:
    """The owner's forgotten removal comes back and takes effect with the owner, who tells nobody."""
    plant(
        monkeypatch,
        inbound,
        "_settle",
        'members.on_removal_returned(store, copy.keys, copy.share_id, env["body"], env["seq"])',
        "pass",
    )


def gap_kept_quiet(monkeypatch: pytest.MonkeyPatch) -> None:
    """What waits for a missing one is never shown to its author, who alone knows that a backup cost it."""
    plant(monkeypatch, sync, "compose", "left = _ahead(store, row, peer, left, envelopes)\n", "pass\n")


def says_up_to_date(monkeypatch: pytest.MonkeyPatch) -> None:
    """How someone stands counts what is still to go to them, and not what this side waits for."""
    plant(monkeypatch, sync, "standing", "unsent or files or ahead", "unsent or files")


class Case(NamedTuple):
    bug: Plant
    rule: str
    seed: int


CASES = (
    Case(welcome_read_outside, DOOR, 9),  # 3 of 12
    Case(yes_read_outside, ONE_CARD, 11),  # 5 of 12
    Case(let_back_in, STAYS_OUT, 6),  # 3 of 12, one of them by SAME_PEOPLE
    Case(dropped_ahead, EARLY, 0),  # 11 of 12
    Case(clock_alone, SAME, 11),  # 11 of 12
    Case(numbers_alone, SAME_LOG, 8),  # 12 of 12, four of them by SAME and five by SAME_PEOPLE
    Case(anyone_known, NO_LEAK, 9),  # 7 of 12
    Case(removal_kept_quiet, SAME_PEOPLE, 7),  # 1 of 12
    Case(gap_kept_quiet, NOTHING_WAITS, 4),  # 3 of 12
    Case(says_up_to_date, HONEST, 7),  # 11 of 12
    Case(stranger_judged, ONE_VERDICT, 3),  # 1 of 12
)


@pytest.mark.parametrize("case", CASES, ids=lambda c: c.bug.__name__)
def test_a_planted_bug_breaks_its_rule(case: Case, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    case.bug(monkeypatch)
    world = World(case.seed, tmp_path, monkeypatch)
    try:
        with pytest.raises(Broken) as found:
            world.story()
    finally:
        world.close()
    assert found.value.rule == case.rule, found.value

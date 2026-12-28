"""Every short order of what can happen to a swarm that looks something up (`research_kit.ResearchWorld`), the
rules looked at after each event; and the same with a rule taken out."""

from __future__ import annotations

import os
from collections.abc import Callable, Iterator, Sequence
from pathlib import Path
from typing import Any

import pytest

import research_kit as kit
import swarm_kit as swarms
from athena.swarm import claims, row
from athena.swarm.research import Research
from orders_kit import Found, explore, held, planted
from research_kit import ResearchWorld, asking, opener

DEEPER = int(os.environ.get("ATHENA_ORDERS_DEPTH", "0"))
GIVE, LOOK = "she gives work out", "she looks at work"
SMALL: dict[str, Any] = {"rounds": 1, "limits": {"tries_max": 3}, "late": False}
#: Both answers are in, both chapters are told, and only the end is left.
TO_THE_END = (GIVE, GIVE, "q1 1 ends: well", LOOK, LOOK, "q2 1 ends: well", LOOK, LOOK, LOOK)

World = Callable[..., ResearchWorld]


@pytest.fixture
def made(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[World]:
    yield from opener(tmp_path, monkeypatch)


def walk(world: ResearchWorld, depth: int) -> Found:
    found = explore(world, depth=depth + DEEPER)
    print(found, dict(found.reached))
    return found


def whole(world: ResearchWorld) -> Found:
    found = walk(world, 60)
    assert found.verdict == "whole", str(found)
    return found


def test_every_order_of_answers_good_made_up_and_lost(made: World) -> None:
    world = made(ends=("well", "made up", "lost"), stops=False, closes=False, **SMALL)
    held(whole(world), swarms.SIDE_BY_SIDE, swarms.SENT_BACK, swarms.ASKED, swarms.HANDED, swarms.PART)


def test_every_order_with_a_stop_and_with_restarts(made: World) -> None:
    world = made(ends=("well",), **{**SMALL, "limits": {"tries_max": 2}})
    held(whole(world), swarms.RESTARTED, swarms.HANDED, swarms.PART, swarms.NOTHING)


def test_anything_while_she_reads_the_pages(made: World) -> None:
    world = made(GIVE, GIVE, "q1 1 ends: well", ends=("well",), looks=True, **SMALL)
    held(walk(world, 3), swarms.CUT_SHORT, swarms.LOOK, swarms.RESTARTED)


def test_the_app_dies_before_any_write(made: World) -> None:
    held(walk(made(GIVE, GIVE, "q1 1 ends: well", ends=("well",), deaths=True, **SMALL), 4), swarms.LOOK)
    end = made(*TO_THE_END, ends=("well",), deaths=True, **SMALL)
    assert end.swarm().status == "finishing"
    held(walk(end, 4), swarms.HANDED)


# --- the same with a rule taken out -------------------------------------------------------------------------


def test_a_made_up_quote_gets_in_when_the_page_is_not_looked_at(
    made: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(claims, "passage", lambda text, quote: quote)
    world = made(ends=("made up",), stops=False, closes=False, **SMALL)
    planted("no look at the page", lambda: walk(world, 12), kit.REAL)


def test_a_finding_is_written_twice_when_what_is_there_is_not_looked_for(
    made: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    def keep(self: Research, space_id: str, one: claims.Claim) -> str:
        body = {**claims.body(one), "where": os.urandom(2).hex()}
        return self._at._need().records.put(space_id, "finding", body, "athena", None)["id"]

    monkeypatch.setattr(Research, "_keep", keep)
    planted("no look for the record", lambda: walk(made(*TO_THE_END, ends=("well",), **SMALL), 3), kit.ONCE)


def test_findings_stay_of_a_swarm_that_was_dropped_when_they_are_written_early(
    made: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    unchecked = row.unchecked
    world = made(ends=("well",), **SMALL)

    def early(kept: Any, chapter: str) -> None:
        unchecked(kept, chapter)
        for one in (o for p in kept.pieces for o in kept.about(p["id"]).get("claims", [])):
            world.daemon.swarms._research._keep(kept.space_id, claims.Claim(**one))

    monkeypatch.setattr(row, "unchecked", early)
    planted("written as they come", lambda: walk(world, 5), kit.AT_THE_END)


def test_a_claim_is_lost_when_a_chapter_is_told_too_early(
    made: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    """What waits in the row is what is written: leaving some of it out is seen."""
    monkeypatch.setattr("athena.swarm.research._found", _first_only)
    world = made(ends=("well",), stops=False, closes=False, plan=asking(["q1"]), **SMALL)
    planted("half of it", lambda: walk(world, 12), kit.NONE_LOST)


def _first_only(kept: Any, chapter: str) -> Sequence[claims.Claim]:
    mine = [p for p in kept.pieces if p["chapter"] == chapter and p["status"] == "joined"]
    return [claims.Claim(**one) for p in mine for one in kept.about(p["id"])["claims"][:1]]

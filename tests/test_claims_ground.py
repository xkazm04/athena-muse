"""What a twin's claims may rest on (ADR 0037, D06): the person's own words. Not the twin's earlier
messages, though they went from the person's account (they carry the send's key), and not what a
person's message quotes of someone else."""

from __future__ import annotations

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from missions_kit import ASKED, FIRST, THREAD, MissionEngine, MissionWorld, live_twin, mine, theirs, use
from test_twin_missions import start, waiting

FEE = "Yes, the $500 fee stands, paid on delivery."


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def held_for_the_amount(world: MissionWorld) -> None:
    assert world.sent == []
    (card,) = waiting(world)
    assert card["args"]["reason"] == "risk"
    assert any("$500" in risk for risk in card["args"]["risks"])


def test_an_amount_the_twin_wrote_before_is_not_the_persons_to_repeat(
    world: MissionWorld, engine: MissionEngine
) -> None:
    twin_id = live_twin(world, engine)
    twins_earlier = mine(
        "m3", "There is a $500 fee, paid on delivery.", extra={"X-Athena-Key": "tw" + "0" * 30}
    )
    world.threads[THREAD] = [mine("m1", FIRST), theirs("m2", ASKED), twins_earlier, theirs("m4", "Ok, deal?")]
    engine.draft = {**engine.draft, "text": FEE, "confidence": 95, "risks": []}
    start(world, twin_id)
    held_for_the_amount(world)


def test_an_amount_the_person_only_quoted_is_not_theirs(world: MissionWorld, engine: MissionEngine) -> None:
    twin_id = live_twin(world, engine)
    quoting = "Let me think about it.\n\nOn Mon, Lumen Vale wrote:\n> I would do it for a $500 fee."
    world.threads[THREAD] = [mine("m1", FIRST), theirs("m2", ASKED), mine("m3", quoting), theirs("m4", "Ok?")]
    engine.draft = {**engine.draft, "text": FEE, "confidence": 95, "risks": []}
    start(world, twin_id)
    held_for_the_amount(world)


def test_an_amount_the_person_wrote_themselves_still_grounds_it(
    world: MissionWorld, engine: MissionEngine
) -> None:
    twin_id = live_twin(world, engine)
    theirs_own = mine("m3", "There is a $500 fee, paid on delivery.")
    world.threads[THREAD] = [mine("m1", FIRST), theirs("m2", ASKED), theirs_own, theirs("m4", "Ok, deal?")]
    engine.draft = {**engine.draft, "text": FEE, "confidence": 95, "risks": []}
    start(world, twin_id)
    assert len(world.sent) == 1

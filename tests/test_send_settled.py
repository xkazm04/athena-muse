"""How a send that may have gone is settled (ADR 0056). Found on waking, the card's end writes a receipt
with the send's key, so the pending list stops saying it may have gone. A draft held again after an
automatic send went unconfirmed is the twin's words only: the line that says an assistant sent it
belongs to a message sent alone, not to one the person signs."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from starlette.testclient import TestClient

from athena import pending
from athena.app import Daemon
from athena.twins import missions
from missions_kit import REPLY, MissionEngine, MissionWorld, live_twin, use
from test_twin_missions import asked_thread, sign, start, waiting
from test_twin_send_checks import held


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def kinds(daemon: Daemon, space_id: str) -> list[str]:
    view = pending.build(pending.gather(daemon, space_id), datetime.now(UTC))
    return [item["kind"] for item in view["items"]]


def test_a_send_found_on_waking_leaves_the_pending_list(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    _, _, card = held(world, engine)
    world.lost = True  # it went, and nobody heard
    sign(world, card["id"], status=400)
    world.lost = False
    space_id = card["space_id"]
    assert kinds(daemon, space_id) == ["twin_draft"]  # the card says it may have gone, while it waits
    assert missions.recheck_all(daemon) == 1
    after = daemon.gate.get(card["id"])
    assert (after["state"], after["outcome"]) == ("approved", missions.FOUND_SIGN)
    assert kinds(daemon, space_id) == []  # nothing may have happened any more: it is known
    key = card["args"]["idempotency_key"]
    unknown, found = daemon.receipts.by_key(key)
    assert (unknown["outcome"], found["outcome"], found["reason"]) == ("unknown", "ok", missions.FOUND_SIGN)
    assert found["card_id"] == card["id"] and found["actor"] == "person"
    run = daemon.gate.operations.get(card["id"])
    assert run is not None and run.state == "confirmed"
    assert len(world.sent) == 1


def test_a_draft_held_again_after_an_unconfirmed_automatic_send_carries_no_disclosure(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    world.send_status = 503  # no answer: it may have gone
    mission = start(world, twin_id)
    world.send_status = 200
    missions.run(daemon, engine, twin_id, mission["id"])
    (card,) = waiting(world)
    assert card["args"]["text"] == REPLY and missions.DISCLOSURE not in card["args"]["text"]
    assert card["args"]["pending"]["text"].endswith(missions.DISCLOSURE)  # what may have gone, as it went
    sign(world, card["id"])
    (sent,) = world.sent
    assert sent["text"] == REPLY  # the person signed it: it goes as theirs (ADR 0036)

"""The latest outcome per key decides what may have happened (ADR 0061). A key's receipts are one action's
attempts (ADR 0056): it may have happened while an `unknown` attempt has no `ok` after it. An `ok`
settles every `unknown` before it, and a `failed` attempt ends only itself: a refused re-send says
nothing of the try before it, and a failure before an uncertain try never hides it. One key is one
line: its card's while the card waits, else its newest `unknown` receipt's."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from starlette.testclient import TestClient

from athena import pending
from athena.app import Daemon
from athena.contracts import ReceiptOutcome
from athena.twins import missions
from missions_kit import MissionEngine, MissionWorld, use
from test_twin_missions import sign
from test_twin_send_checks import held


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def _items(daemon: Daemon, space: str) -> list[tuple[str, str]]:
    return [(i["kind"], i["ref"]) for i in pending.view(daemon, space, datetime.now(UTC))["items"]]


def _receipts(daemon: Daemon, space: str, key: str, *outcomes: ReceiptOutcome) -> list[str]:
    ids = []
    for outcome in outcomes:
        written = daemon.receipts.write(
            space_id=space,
            actor="routine",
            action="gmail.send",
            target="ada@example.org",
            summary="Send the invoice",
            outcome=outcome,
            key=key,
        )
        ids.append(written["id"])
    return ids


@pytest.mark.parametrize(
    ("outcomes", "listed"),
    [
        (("failed", "unknown"), 1),  # a failure before an uncertain try never hides it
        (("unknown", "failed"), 0),  # a refusal says nothing of the try before it
        (("ok", "unknown"), 1),  # it went once, and a later try may have gone too
        (("unknown", "unknown"), 1),  # two uncertain tries are one line: the newest
        (("unknown", "ok", "unknown"), 2),
        (("unknown", "ok"), None),  # it went: settled
        (("unknown", "failed", "ok"), None),
    ],
)
def test_the_latest_outcome_per_key_decides(
    daemon: Daemon, outcomes: tuple[ReceiptOutcome, ...], listed: int | None
) -> None:
    space = daemon.spaces.create({"name": "Invoices"})["id"]
    ids = _receipts(daemon, space, "k_invoice", *outcomes)
    assert _items(daemon, space) == ([] if listed is None else [("unknown", ids[listed])])


def test_another_keys_outcome_never_settles_this_one(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Invoices"})["id"]
    (maybe,) = _receipts(daemon, space, "k_one", "unknown")
    _receipts(daemon, space, "k_two", "ok")
    assert _items(daemon, space) == [("unknown", maybe)]


def test_a_refused_re_send_leaves_its_card_as_the_one_line_until_the_person_decides(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    _, _, card = held(world, engine)
    space, key = card["space_id"], card["args"]["idempotency_key"]
    world.send_status = 503  # no answer: it may have gone
    sign(world, card["id"], status=400)
    sign(world, card["id"], status=400)  # looked for, not found: it still may have gone
    assert daemon.gate.get(card["id"])["args"]["resend"] is True
    world.send_status = 400  # the re-send the person asked for is refused
    sign(world, card["id"], status=400)
    outcomes = [r["outcome"] for r in daemon.receipts.by_key(key)]
    assert outcomes == ["unknown", "unknown", "failed"]
    assert world.sent == []
    # The card waits and says the first try may have gone: it is the one line for the key.
    after = daemon.gate.get(card["id"])
    assert after["state"] == "waiting" and isinstance(after["args"].get("pending"), dict)
    assert _items(daemon, space) == [("twin_draft", card["id"])]
    view = pending.view(daemon, space, datetime.now(UTC))
    assert "may have gone already" in view["items"][0]["line"]
    # Declined, the card no longer speaks for it: the first try may still have gone, said once.
    r = world.client.post(f"/decisions/{card['id']}", json={"verdict": "decline"})
    assert r.status_code == 200 and r.json()["state"] == "declined"
    newest = daemon.receipts.by_key(key)[1]
    assert _items(daemon, space) == [("unknown", newest["id"])]
    assert missions.recheck_all(daemon) == 0  # a declined card is not looked for again

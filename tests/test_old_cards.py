"""Old permissions and cards behave (ADR NEXT-O): an agent's minutes count from the signature inside its
connection's end; a grant nobody can use any more is set aside; closing a project withdraws the cards
waiting in it, each ending the way its owner understands."""

from __future__ import annotations

import json
import time
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from agents_kit import connect, project
from apps_fake import HttpApp
from athena import retention
from athena.app import Daemon
from athena.contracts import ROUTES, Card
from athena.people import members
from missions_kit import MissionEngine, MissionWorld, live_twin
from people_kit import Side, exchange, say_yes, share
from runs_kit import Kit, kit
from test_develop import view
from test_runs import branches
from test_twin_missions import asked_thread, engine, get, start, world

__all__ = ["engine", "kit", "world"]

ERASE = {"tools": ["queue__erase"], "max_calls": 2, "minutes": 30}
CLOSED = "The project was closed."


@pytest.fixture
def app() -> Iterator[HttpApp]:
    with HttpApp() as served:
        yield served


def when(iso: str) -> float:
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp()


def granted(client: TestClient, daemon: Daemon, space: str, **body: Any) -> tuple[str, Card]:
    body.setdefault("ceiling", ERASE)
    made = connect(client, space, **body)
    lease_id = made["lease"]["id"]
    return lease_id, daemon.gate.get(made["lease"]["ceiling"]["card_id"])


def close(client: TestClient, space: str) -> dict[str, Any]:
    for phase in ("delivered", "closed"):
        got = client.post(ROUTES["space_phase"].format(id=space), json={"phase": phase})
        assert got.status_code == 200, got.text
    body: dict[str, Any] = got.json()
    return body


def signed_late(daemon: Daemon, lease_id: str, card: Card, by_s: float) -> float:
    lease = daemon.mcp.agent(lease_id)
    assert lease is not None and lease.ceiling is not None
    now = time.time() + by_s
    lease.ceiling.clock = lambda: now
    daemon.gate.resolve(card["id"], "approve")
    return now


def test_the_minutes_count_from_the_signature_and_are_on_disk(
    client: TestClient, daemon: Daemon, app: HttpApp
) -> None:
    space = project(daemon, app.url)
    lease_id, card = granted(client, daemon, space, label="Claude", minutes=120)
    assert card["args"] == {
        "lease_id": lease_id,
        "label": "Claude",
        "tools": ["queue__erase"],
        "max_calls": 2,
        "minutes": 30,
    }
    now = signed_late(daemon, lease_id, card, 40 * 60)  # after the card's own 30 minutes
    [row] = daemon.store.query("SELECT ceiling_json FROM agent_leases WHERE id = ?", (lease_id,))
    assert abs(when(json.loads(row[0])["deadline"]) - (now + 30 * 60)) <= 2


def test_the_minutes_never_outlast_the_connection(client: TestClient, daemon: Daemon, app: HttpApp) -> None:
    space = project(daemon, app.url)
    lease_id, card = granted(client, daemon, space, minutes=30)
    signed_late(daemon, lease_id, card, 20 * 60)
    lease = daemon.mcp.agent(lease_id)
    assert lease is not None and lease.ceiling is not None
    assert abs(lease.ceiling.deadline - when(lease.expires)) <= 2


def test_a_revoked_agents_grant_is_set_aside_at_once(
    client: TestClient, daemon: Daemon, app: HttpApp
) -> None:
    space = project(daemon, app.url)
    lease_id, card = granted(client, daemon, space)
    client.delete(ROUTES["space_agent"].format(id=space, lease_id=lease_id))
    after = daemon.gate.get(card["id"])
    assert after["state"] == "superseded" and "access was ended" in after["outcome"]


def test_a_grant_whose_agents_time_ran_out_is_set_aside_not_signed(
    client: TestClient, daemon: Daemon, app: HttpApp
) -> None:
    space = project(daemon, app.url)
    _, card = granted(client, daemon, space, minutes=1)
    _, listed = granted(client, daemon, space, label="Other", minutes=1)
    daemon.mcp._clock = lambda: time.monotonic() + 3600  # type: ignore[attr-defined]
    assert daemon.gate.resolve(card["id"], "approve")["state"] == "superseded"
    daemon.agents.list(daemon, space)
    assert daemon.gate.get(listed["id"])["state"] == "superseded"


def test_a_restart_sets_aside_the_grant_of_an_agent_that_left(tmp_path: Path, app: HttpApp) -> None:
    first = Daemon.open(tmp_path / "data")
    space = project(first, app.url)
    lease_id = first.agents.connect(first, space, {"label": "Claude", "ceiling": ERASE})["lease"]["id"]
    [card] = first.gate.list("waiting")
    first.store.close()
    again = Daemon.open(tmp_path / "data")
    after = again.gate.get(card["id"])
    assert after["state"] == "superseded" and "no longer connected" in after["outcome"]
    assert again.agents.view(again, lease_id)["state"] == "ended"
    again.store.close()


def test_closing_withdraws_what_waits_and_reopening_brings_nothing_back(
    client: TestClient, daemon: Daemon, app: HttpApp
) -> None:
    space = project(daemon, app.url)
    _, grant = granted(client, daemon, space)
    plain = daemon.gate.file(space, "app_act", {"tool": "erase"}, "Erase the queue")
    tried = daemon.gate.file(space, "app_act", {"interrupted": {"at": "2026-12-01T00:00:00Z"}}, "Again")
    elsewhere = daemon.gate.file("", "forget", {"id": "mem_1"}, "Forget that")
    answer = close(client, space)
    assert "Withdrew 3 waiting cards: the project was closed." in answer["retention"]["stopped"]
    for card in (grant, plain):
        after = daemon.gate.get(card["id"])
        assert (after["state"], after["outcome"]) == ("superseded", CLOSED)
    assert "may already have happened" in daemon.gate.get(tried["id"])["outcome"]
    assert [c["id"] for c in daemon.gate.list("waiting")] == [elsewhere["id"]]
    assert retention.close(daemon, space).cards == 0
    client.post(ROUTES["space_phase"].format(id=space), json={"phase": "active"})
    assert [c["id"] for c in daemon.gate.list("waiting")] == [elsewhere["id"]]


def test_a_signature_being_carried_out_is_not_withdrawn(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Mix"})["id"]
    card = daemon.gate.file(space, "app_act", {}, "Erase the queue")
    during: list[int] = []
    daemon.gate.set_executor(lambda _c: during.append(retention.close(daemon, space).cards) or "Done.")
    assert daemon.gate.resolve(card["id"], "approve")["state"] == "approved"
    assert during == [0]


def test_closing_ends_a_twins_waiting_draft_without_teaching_it_a_no(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon, client: TestClient
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    engine.draft = {**engine.draft, "confidence": 70}
    mission = start(world, twin_id)
    [card] = daemon.gate.list("waiting")
    judged = daemon.store.query("SELECT COUNT(*) FROM examples WHERE verdict = 'no'")[0][0]
    close(client, card["space_id"])
    after = daemon.gate.get(card["id"])
    assert (after["state"], after["outcome"]) == ("superseded", CLOSED)
    assert get(world, twin_id, mission["id"])["state"] == "handed_back"
    assert daemon.store.query("SELECT COUNT(*) FROM examples WHERE verdict = 'no'")[0][0] == judged
    assert world.sent == []


def test_a_send_that_may_have_gone_keeps_its_card(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Mix"})["id"]
    card = daemon.gate.file(space, "twin_send", {"pending": {"key": "k"}}, "Send it")
    assert retention.close(daemon, space).cards == 0
    assert daemon.gate.get(card["id"])["state"] == "waiting"


def test_closing_tells_a_person_waiting_to_join_that_they_were_not_let_in(tmp_path: Path) -> None:
    owner, guest = Side("Owner", tmp_path), Side("Guest", tmp_path)
    share_id = share(owner)
    say_yes(owner, guest, share_id)
    exchange(guest, owner, share_id)
    [card] = owner.cards()
    who = str(card["args"]["fp"])
    retention.close(owner.daemon, owner.space(share_id))
    after = owner.daemon.gate.get(card["id"])
    assert (after["state"], after["outcome"]) == ("declined", CLOSED)
    found = members.roster.member(owner.store, share_id, who)
    assert found is None or found["state"] != "pending"
    owner.close()
    guest.close()


def test_closing_drops_a_waiting_merge_as_a_decline_does(kit: Kit) -> None:
    run = kit.run()
    assert retention.close(kit.daemon, kit.space).cards == 1
    card = kit.daemon.gate.get(run["card"])
    assert (card["state"], card["outcome"]) == ("declined", CLOSED)
    assert kit.daemon.runs.view(kit.space)["runs"][0]["status"] == "stopped"
    assert run["branch"] in branches(kit)


def test_the_close_preview_names_the_cards_even_when_nothing_else_runs(
    client: TestClient, daemon: Daemon
) -> None:
    space = daemon.spaces.create({"name": "Mix"})["id"]
    client.post(ROUTES["space_phase"].format(id=space), json={"phase": "delivered"})
    daemon.gate.file(space, "app_act", {}, "Erase the queue")
    line = "Withdrew 1 waiting card: the project was closed."
    assert line in view(client, space)["close"]["retention"]["stopped"]
    assert client.get(ROUTES["space_retention"].format(id=space)).json()["stopped"] == []

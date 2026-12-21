"""A project's life: active -> delivered -> active (grow) or closed. A closed project starts nothing new:
no turn, no twin send, no routine run, no agent; closing ends the access it had given."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from agents_kit import connect, rpc
from agents_kit import project as agent_project
from athena import turn
from athena.app import Daemon
from athena.busy import Busy
from athena.engine import TextDelta, ToolCall, Usage
from athena.errors import ApiError
from athena.spaces import Spaces
from athena.store import Store
from athena.twins import missions
from routines_kit import host, kind, watch_of
from routines_kit import project as records_project
from twins_web_kit import web_twin


class Says:
    id = "scripted"
    model = "test"
    simulated = True
    cost_estimated = False

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        yield TextDelta("Done.")

    def probe(self) -> Any:
        return {"ok": True}


def phase(client: TestClient, space: str, to: str) -> Any:
    return client.post(f"/spaces/{space}/phase", json={"phase": to})


def closed(daemon: Daemon, space: str) -> None:
    daemon.spaces.set_phase(space, "delivered")
    daemon.spaces.set_phase(space, "closed")


def refused(fn: Any, *args: Any) -> ApiError:
    with pytest.raises(ApiError) as e:
        fn(*args)
    assert e.value.error == "space_closed" and e.value.status == 409
    return e.value


# --- transitions ----------------------------------------------------------------------------------


def test_a_project_is_delivered_grows_and_closes(client: TestClient) -> None:
    space = client.post("/spaces", json={"name": "Release"}).json()["id"]
    assert "phase" not in client.get(f"/spaces/{space}").json()  # active, the default
    r = phase(client, space, "closed")
    assert r.status_code == 400 and "Deliver the project first" in r.json()["reason"]
    assert phase(client, space, "delivered").json()["phase"] == "delivered"
    assert phase(client, space, "delivered").json()["phase"] == "delivered"  # again: nothing changes
    assert "phase" not in phase(client, space, "active").json()  # grow
    assert phase(client, space, "delivered").status_code == 200
    assert phase(client, space, "closed").json()["phase"] == "closed"
    assert client.get("/spaces").json()["spaces"][0]["phase"] == "closed"
    for to in ("active", "delivered"):
        r = phase(client, space, to)
        assert r.status_code == 409 and r.json()["error"] == "space_closed"
    assert phase(client, space, "closed").status_code == 200  # closed again: nothing changes
    assert client.delete(f"/spaces/{space}").status_code == 200  # erase still removes it


def test_phase_refusals(client: TestClient) -> None:
    space = client.post("/spaces", json={"name": "A"}).json()["id"]
    for bad in ({}, {"phase": "done"}, {"phase": 1}):
        assert phase(client, space, "x").status_code == 400
        assert client.post(f"/spaces/{space}/phase", json=bad).status_code == 400
    assert phase(client, "core", "delivered").status_code == 404
    assert phase(client, "spc_nope", "delivered").status_code == 404


def test_closing_waits_for_athena_to_finish(client: TestClient, daemon: Daemon) -> None:
    space = client.post("/spaces", json={"name": "A"}).json()["id"]
    phase(client, space, "delivered")
    with daemon.busy.turn(space):
        r = phase(client, space, "closed")
    assert r.status_code == 409 and r.json()["error"] == "space_busy"
    assert phase(client, space, "closed").status_code == 200


def test_a_project_stored_before_phases_reads_as_active(tmp_path: Path) -> None:
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript(
        "CREATE TABLE spaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, brief TEXT NOT NULL, "
        "apps TEXT NOT NULL, hue INTEGER NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL);"
        "INSERT INTO spaces VALUES ('spc_0000000000bb', 'Old', '', '[]', 3, "
        "'2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z');"
    )
    old.close()
    store = Store(path)
    spaces = Spaces(store, Busy())
    assert "phase" not in spaces.get("spc_0000000000bb") and spaces.phase("spc_0000000000bb") == "active"
    store.run("UPDATE spaces SET phase = 'sideways'")  # a row that does not read is active
    assert spaces.phase("spc_0000000000bb") == "active"
    store.close()


# --- what a closed project refuses ----------------------------------------------------------------


def test_a_closed_project_takes_no_turn_and_a_delivered_one_still_does(
    client: TestClient, daemon: Daemon
) -> None:
    space = daemon.spaces.create({"name": "A"})["id"]
    daemon.spaces.set_phase(space, "delivered")
    list(turn.run_turn(daemon, Says(), "how did it go?", space))  # type: ignore[arg-type]
    assert daemon.conversation.list(space)[-1]["text"] == "Done."
    daemon.spaces.set_phase(space, "closed")
    error = refused(turn.run_turn, daemon, Says(), "one more thing", space)
    assert "takes no new turns" in error.reason
    r = client.post("/run", json={"text": "hello", "space_id": space})
    assert r.status_code == 409 and r.json()["error"] == "space_closed"
    assert client.get(f"/conversation?space_id={space}").status_code == 200  # it still reads
    assert client.get(f"/spaces/{space}/memory").status_code == 200


def test_a_card_waiting_in_a_closed_project_does_not_run_and_can_be_declined(
    client: TestClient, daemon: Daemon
) -> None:
    space = daemon.spaces.create({"name": "A"})["id"]
    filed = turn.dispatch(daemon, space, ToolCall("c", "propose_brief", {"brief": "new brief"}))
    assert filed.card is not None
    closed(daemon, space)
    r = client.post(f"/decisions/{filed.card['id']}", json={"verdict": "approve"})
    assert r.status_code == 409 and r.json()["error"] == "space_closed"
    assert daemon.spaces.get(space)["brief"] == ""
    assert (
        client.post(f"/decisions/{filed.card['id']}", json={"verdict": "decline"}).json()["state"]
        == "declined"
    )


def test_a_closed_projects_twin_sends_nothing(daemon: Daemon) -> None:
    space, twin_id = web_twin(daemon, ("gmail",), state="live")
    closed(daemon, space)
    refused(missions.create, daemon, twin_id, {"thread": "a@example.com", "goal": "say hi"})
    refused(missions.run, daemon, Says(), twin_id, "msn_000000000001")
    card = daemon.gate.file(space, "twin_send", {"twin_id": twin_id, "text": "hi"}, "Send hi")
    error = refused(turn.execute, daemon, card)
    assert "decline the card" in error.reason


def test_a_closed_projects_routines_do_not_run(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []
    kind(monkeypatch, lambda ctx: calls.append(ctx.routine["id"]))
    space = records_project(daemon, ["creator", "track"])
    routine_id = watch_of(daemon, space)
    running = host(daemon)
    closed(daemon, space)
    assert running.tick() == [] and calls == []
    assert daemon.routines.last(routine_id) is None  # a tick wrote nothing
    error = refused(running.run_now, routine_id)
    assert "routines do not run" in error.reason
    assert calls == []


def test_a_closed_project_takes_no_agent_and_closing_revokes_the_live_ones(
    client: TestClient, daemon: Daemon
) -> None:
    space = agent_project(daemon)
    made = connect(client, space)
    token = made["token"]
    plain = client.post("/mcp/lease", json={"space_id": space}).json()["token"]
    assert rpc(client, token, "tools/list").status_code == 200
    phase(client, space, "delivered")
    assert rpc(client, token, "tools/list").status_code == 200  # delivered: access stands
    assert phase(client, space, "closed").status_code == 200
    for held in (token, plain):
        assert rpc(client, held, "tools/list").status_code == 401
    lease = client.get(f"/spaces/{space}/agents").json()["agents"][0]
    assert lease["state"] == "ended"
    assert daemon.store.query("SELECT revoked FROM agent_leases WHERE id = ?", (lease["id"],))[0][0]
    r = client.post(f"/spaces/{space}/agents", json={"label": "Another"})
    assert r.status_code == 409 and r.json()["error"] == "space_closed"
    r = client.post("/mcp/lease", json={"space_id": space})
    assert r.status_code == 409 and r.json()["error"] == "space_closed"

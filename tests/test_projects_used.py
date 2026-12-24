"""The projects the person uses come first (ADR NEXT-ag): when each was last used, the limit that counts
open projects only, and no core fact moved into a closed one."""

from __future__ import annotations

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.errors import ApiError
from athena.usage.params import Params

OLD = "2000-01-01T00:00:00Z"


def make(daemon: Daemon, name: str) -> str:
    return daemon.spaces.create({"name": name})["id"]


def said_at(daemon: Daemon, space: str, at: str) -> None:
    turn = daemon.conversation.append(space, "person", "hello")
    daemon.store.run("UPDATE turns SET created = ? WHERE id = ?", (at, turn["id"]))


def test_used_is_the_last_turn_or_updated_if_later(client: TestClient, daemon: Daemon) -> None:
    talked, edited = make(daemon, "talked"), make(daemon, "edited")
    daemon.store.run("UPDATE spaces SET updated = ?", (OLD,))
    said_at(daemon, talked, "2026-12-01T10:00:00Z")
    said_at(daemon, talked, "2026-12-02T10:00:00Z")
    said_at(daemon, edited, "1999-01-01T00:00:00Z")

    used = {s["id"]: s["used"] for s in client.get("/spaces").json()["spaces"]}

    assert used == {talked: "2026-12-02T10:00:00Z", edited: OLD}
    assert client.get(f"/spaces/{talked}").json()["used"] == "2026-12-02T10:00:00Z"


def limit(daemon: Daemon, most: int) -> None:
    Params(daemon.settings).set("projects_max", most)


def test_the_limit_is_the_setting_and_counts_open_projects_only(client: TestClient, daemon: Daemon) -> None:
    limit(daemon, 10)
    spaces = [make(daemon, f"p{n}") for n in range(10)]
    refused = client.post("/spaces", json={"name": "one more"})
    assert refused.status_code == 400
    assert refused.json()["reason_code"]["code"] == "refusals.projects_full"
    daemon.spaces.set_phase(spaces[0], "delivered")
    assert daemon.spaces.full() is not None  # delivered is open still

    daemon.spaces.set_phase(spaces[0], "closed")

    assert daemon.spaces.full() is None
    make(daemon, "one more")
    with pytest.raises(ApiError, match="10 projects are open"):
        make(daemon, "and another")
    limit(daemon, 11)
    make(daemon, "and another")


def test_no_core_fact_is_moved_into_a_closed_project(client: TestClient, daemon: Daemon) -> None:
    space = make(daemon, "A")
    daemon.spaces.set_phase(space, "delivered")
    daemon.spaces.set_phase(space, "closed")
    fact = daemon.memory.write_fact("", "the tax ID lives in the blue folder")

    refused = client.post(f"/spaces/core/memory/{fact['id']}/move", json={"space_id": space})

    assert refused.json()["error"] == "space_closed"
    assert daemon.store.query("SELECT space_id FROM memory WHERE id = ?", (fact["id"],))[0][0] == ""

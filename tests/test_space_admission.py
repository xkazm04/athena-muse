"""Project admission (ADR 0060): an erased project leaves no lease that works, and a closed or erased
project starts no work through any door, while what it keeps still reads."""

from __future__ import annotations

from typing import Any

from starlette.testclient import TestClient

from agents_kit import connect, rpc
from agents_kit import project as agent_project
from athena.app import Daemon

URL = "http://127.0.0.1:9/mcp"


def _plain(client: TestClient, daemon: Daemon, space_id: str) -> str:
    daemon.mcp_url = URL
    r = client.post("/mcp/lease", json={"space_id": space_id})
    assert r.status_code == 200, r.text
    token: str = r.json()["token"]
    return token


def _call(client: TestClient, token: str, name: str, **arguments: Any) -> Any:
    return rpc(client, token, "tools/call", {"name": name, "arguments": arguments})


# --- P2: erase revokes every lease --------------------------------------------------------------------


def test_erasing_a_project_ends_its_plain_leases_too(client: TestClient, daemon: Daemon) -> None:
    space = agent_project(daemon)
    agent = connect(client, space)["token"]
    plain = _plain(client, daemon, space)
    other = daemon.spaces.create({"name": "Other"})["id"]
    kept = _plain(client, daemon, other)
    assert client.delete(f"/spaces/{space}").status_code == 200
    for token in (agent, plain):
        assert rpc(client, token, "tools/list").status_code == 401
        r = _call(client, token, "remember", text="Mara prefers calls after 10")
        assert r.status_code == 401
    # Nothing was written for a project that is not there, and the export holds no orphan.
    assert daemon.store.query("SELECT COUNT(*) FROM memory WHERE space_id = ?", (space,))[0][0] == 0
    assert "Mara prefers" not in client.get("/export").text
    assert rpc(client, kept, "tools/list").status_code == 200  # another project's lease stands

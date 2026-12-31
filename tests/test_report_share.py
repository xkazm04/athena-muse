"""What an outside host sees of a report: all of it, once it may read reports; and a plain MCP lease is listed
and revoked, its next call refused."""

from __future__ import annotations

import json
from typing import Any

from starlette.testclient import TestClient

from athena.app import Daemon
from report_kit import project, put, track

URL = "http://127.0.0.1:9/mcp"
SECRET = "Secret Song Alpha"


def _rpc(client: TestClient, token: str, method: str, params: dict[str, Any] | None = None) -> Any:
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}
    return client.post("/mcp", json=body, headers={"Authorization": f"Bearer {token}"})


def _lease(client: TestClient, daemon: Daemon, space_id: str) -> dict[str, Any]:
    daemon.mcp_url = URL
    lease: dict[str, Any] = client.post("/mcp/lease", json={"space_id": space_id}).json()
    return lease


def _show(client: TestClient, token: str) -> dict[str, Any]:
    result: dict[str, Any] = _rpc(client, token, "tools/call", {"name": "show_report"}).json()["result"]
    return result


def _channel(daemon: Daemon) -> str:
    sid = project(daemon)
    put(daemon, sid, "creator", "moss", {"name": "Moss", "followed": True})
    track(daemon, sid, 1, title=SECRET)
    track(daemon, sid, 2, title="Second Song")
    return sid


def test_an_app_that_may_read_the_report_sees_all_of_it(client: TestClient, daemon: Daemon) -> None:
    sid = _channel(daemon)
    # a narrower choice an older version kept (ADR NEXT-us): nothing reads it, and the project opens as ever
    daemon.store.run(
        "INSERT INTO report_shares(space_id, blocks, fields, updated) VALUES (?,?,?,?)",
        (sid, "[]", "{}", "2026-12-20T00:00:00Z"),
    )
    on = [b["id"] for b in client.get(f"/spaces/{sid}/report").json()["spec"]["blocks"]]
    shown = _show(client, _lease(client, daemon, sid)["token"])
    assert SECRET in shown["content"][0]["text"]
    assert [b["id"] for b in shown["structuredContent"]["blocks"]] == on and on[:2] == [
        "d-creators",
        "d-queue",
    ]
    daemon.spaces.erase(sid)
    assert daemon.store.query("SELECT COUNT(*) AS n FROM report_shares")[0]["n"] == 0


# --- plain leases, listed and revoked ----------------------------------------------------------------


def test_a_plain_lease_is_listed_without_its_token_and_revoked_at_once(
    client: TestClient, daemon: Daemon
) -> None:
    sid = _channel(daemon)
    other = project(daemon, name="Other")
    first = _lease(client, daemon, sid)
    second = _lease(client, daemon, sid)
    _lease(client, daemon, other)
    assert first["id"].startswith("pls_") and first["id"] != second["id"]
    _rpc(
        client,
        first["token"],
        "initialize",
        {"protocolVersion": "2025-06-18", "clientInfo": {"name": "Desk"}},
    )
    listed = client.get(f"/spaces/{sid}/leases").json()["leases"]
    assert {x["id"] for x in listed} == {first["id"], second["id"]}
    assert first["token"] not in json.dumps(listed) and second["token"] not in json.dumps(listed)
    one = next(x for x in listed if x["id"] == first["id"])
    assert one["client"] == "Desk" and one["space_id"] == sid and one["created"] and one["expires"]
    assert _rpc(client, first["token"], "tools/list").status_code == 200
    r = client.delete(f"/spaces/{sid}/leases/{first['id']}")
    assert r.status_code == 200 and r.json()["id"] == first["id"] and "token" not in r.json()
    refused = _rpc(client, first["token"], "tools/call", {"name": "show_report"})
    assert refused.status_code == 401  # the next call
    assert _rpc(client, second["token"], "tools/list").status_code == 200  # the other lease holds
    assert [x["id"] for x in client.get(f"/spaces/{sid}/leases").json()["leases"]] == [second["id"]]
    again = client.delete(f"/spaces/{sid}/leases/{first['id']}")
    assert (
        again.status_code == 404
        and again.json()["reason"] == "there is no live lease with that id on this project"
    )
    assert client.delete(f"/spaces/{other}/leases/{second['id']}").status_code == 404  # another project's
    assert client.get("/spaces/sp_nope/leases").status_code == 404


def test_a_turns_lease_is_not_listed_and_cannot_be_revoked_there(client: TestClient, daemon: Daemon) -> None:
    sid = _channel(daemon)
    held = daemon.mcp.mint(sid)  # a turn's lease, not a plain one
    assert held.plain_id is None
    assert client.get(f"/spaces/{sid}/leases").json()["leases"] == []
    assert daemon.mcp.get(held.token) is not None

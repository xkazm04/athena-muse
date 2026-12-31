"""What an outside host sees of a report: all of it, once it may read reports."""

from __future__ import annotations

from typing import Any

from starlette.testclient import TestClient

from athena.app import Daemon
from report_kit import project, put, track

URL = "http://127.0.0.1:9/mcp"
SECRET = "Secret Song Alpha"


def _rpc(client: TestClient, token: str, method: str, params: dict[str, Any] | None = None) -> Any:
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}
    return client.post("/mcp", json=body, headers={"Authorization": f"Bearer {token}"})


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
    shown = _show(client, daemon.mcp.mint(sid).token)
    assert SECRET in shown["content"][0]["text"]
    assert [b["id"] for b in shown["structuredContent"]["blocks"]] == on and on[:2] == [
        "d-creators",
        "d-queue",
    ]
    daemon.spaces.erase(sid)
    assert daemon.store.query("SELECT COUNT(*) AS n FROM report_shares")[0]["n"] == 0

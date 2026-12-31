"""A report-only lease offers the report tools and nothing else (ADR 0060), and the report an outside host
reads names the unit the records hold."""

from __future__ import annotations

import json
from typing import Any

from starlette.testclient import TestClient

from athena.app import Daemon
from athena.report import compose
from report_kit import Fake, block, project, put, spec, track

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
    track(daemon, sid, 1, title=SECRET)
    return sid


def _compose(daemon: Daemon, sid: str, *blocks: dict[str, Any]) -> None:
    compose.compose(daemon, Fake([json.dumps(spec(*blocks, question="What waits for the owner?"))]), sid)


# --- the unit the records hold -------------------------------------------------------------------------


def test_the_host_reads_the_unit_the_records_hold(client: TestClient, daemon: Daemon) -> None:
    sid = project(daemon, kinds=["stat"], name="Shop")
    for value, at in ((100, "2026-10-01T00:00:00Z"), (120, "2026-10-02T00:00:00Z")):
        body = {"metric": "revenue", "value": value, "unit": "USD", "measured_at": at}
        put(daemon, sid, "stat", f"revenue@{at}", body)
    binding = {"kind": "stat", "filter": {"metric": "revenue"}, "agg": "last", "field": "value"}
    said = block("r", "stat", "Revenue", 4, binding=binding, config={"unit": "EUR"})
    compose.compose(daemon, Fake([json.dumps(spec(said, question="What did the shop make?"))]), sid)
    assert [b["id"] for b in client.get(f"/spaces/{sid}/report").json()["spec"]["blocks"]] == ["r"]
    shown = _show(client, daemon.mcp.mint(sid).token)
    assert "Revenue: 120 USD" in shown["content"][0]["text"] and "EUR" not in json.dumps(shown)
    assert shown["structuredContent"]["blocks"][0]["figures"][0]["unit"] == "USD"

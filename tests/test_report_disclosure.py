"""A report-only lease offers the report tools and nothing else (ADR 0060), and the report an outside host
reads names the unit the records hold."""

from __future__ import annotations

import json
import re
import typing
from pathlib import Path
from typing import Any

from starlette.testclient import TestClient

from athena import contracts
from athena.app import Daemon
from athena.report import compose
from report_kit import HEAD, Fake, block, project, put, spec, track

URL = "http://127.0.0.1:9/mcp"
SECRET = "Secret Song Alpha"


def _rpc(client: TestClient, token: str, method: str, params: dict[str, Any] | None = None) -> Any:
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}
    return client.post("/mcp", json=body, headers={"Authorization": f"Bearer {token}"})


def _lease(client: TestClient, daemon: Daemon, space_id: str, **body: Any) -> dict[str, Any]:
    daemon.mcp_url = URL
    r = client.post("/mcp/lease", json={"space_id": space_id, **body})
    assert r.status_code == 200, r.text
    lease: dict[str, Any] = r.json()
    return lease


def _show(client: TestClient, token: str) -> dict[str, Any]:
    result: dict[str, Any] = _rpc(client, token, "tools/call", {"name": "show_report"}).json()["result"]
    return result


def _channel(daemon: Daemon) -> str:
    sid = project(daemon)
    track(daemon, sid, 1, title=SECRET)
    return sid


def _compose(daemon: Daemon, sid: str, *blocks: dict[str, Any]) -> None:
    compose.compose(daemon, Fake([json.dumps(spec(*blocks, question="What waits for the owner?"))]), sid)


# --- a report-only lease ----------------------------------------------------------------------------


def test_a_report_only_lease_offers_the_report_and_nothing_else(client: TestClient, daemon: Daemon) -> None:
    sid = _channel(daemon)
    _compose(daemon, sid, HEAD)
    lease = _lease(client, daemon, sid, scope="report")
    assert lease["scope"] == "report"
    listed = _rpc(client, lease["token"], "tools/list").json()["result"]["tools"]
    assert [t["name"] for t in listed] == ["show_report"]
    for name, args in (("record_list", {"kind": "track"}), ("recall", {"query": "song"}), ("remember", {})):
        out = _rpc(client, lease["token"], "tools/call", {"name": name, "arguments": args}).json()["result"]
        assert out["isError"] is True and out["content"][0]["text"] == "There is no such tool here."
        assert SECRET not in json.dumps(out)
    leases = client.get(f"/spaces/{sid}/leases").json()["leases"]
    assert [(x["id"], x["scope"]) for x in leases] == [(lease["id"], "report")]
    # A plain lease is the project's, as before.
    plain = _lease(client, daemon, sid)
    assert plain["scope"] == "project"
    names = {t["name"] for t in _rpc(client, plain["token"], "tools/list").json()["result"]["tools"]}
    assert {"record_list", "show_report", "recall"} <= names


def test_a_report_only_lease_is_refused_in_plain_words(client: TestClient, daemon: Daemon) -> None:
    daemon.mcp_url = URL
    sid = _channel(daemon)
    r = client.post("/mcp/lease", json={"space_id": sid, "scope": "everything"})
    assert r.status_code == 400 and r.json()["reason"] == "scope must be project or report"
    bare = daemon.spaces.create({"name": "No records"})["id"]
    r = client.post("/mcp/lease", json={"space_id": bare, "scope": "report"})
    assert r.status_code == 400 and r.json()["reason"] == "this project keeps no report to show"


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
    shown = _show(client, _lease(client, daemon, sid)["token"])
    assert "Revenue: 120 USD" in shown["content"][0]["text"] and "EUR" not in json.dumps(shown)
    assert shown["structuredContent"]["blocks"][0]["figures"][0]["unit"] == "USD"


# --- the wire --------------------------------------------------------------------------------------------


def test_the_scope_is_in_both_contracts() -> None:
    ts = (Path(__file__).resolve().parents[1] / "apps/desktop/src/lib/contract.ts").read_text(
        encoding="utf-8"
    )
    union = re.search(r"export type LeaseScope =([^;]+);", ts)
    assert union and set(re.findall(r'"(\w+)"', union.group(1))) == set(typing.get_args(contracts.LeaseScope))
    for name, key, required in (
        ("McpLeaseAsk", "scope", False),
        ("McpLease", "scope", True),
        ("PlainLease", "scope", True),
    ):
        body = re.search(rf"export interface {name} \{{(.*?)\n\}}", ts, re.S)
        assert body and re.search(rf"\n  {key}{'' if required else '[?]'}: ", body.group(1)), name
        assert key in getattr(contracts, name).__annotations__, name

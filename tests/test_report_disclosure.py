"""A share holds its meaning (ADR 0060): a shared part whose kind, binding or settings changed under the
same id is withheld until the person shares it again; a report-only lease offers the report tools and
nothing else; and the report an outside host reads names the unit the records hold."""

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


LIST_H = block("h", "list", "Every song", 6, binding={"kind": "track"}, config={"fields": ["title"]})
COUNT_A = {**HEAD, "id": "a"}


# --- a share holds its meaning -----------------------------------------------------------------------


def test_a_shared_count_recomposed_as_a_list_under_its_id_is_withheld(
    client: TestClient, daemon: Daemon
) -> None:
    sid = _channel(daemon)
    _compose(daemon, sid, HEAD)  # `h` counts the tracks waiting
    r = client.put(f"/spaces/{sid}/report/share", json={"blocks": ["h"]})
    assert r.status_code == 200 and r.json()["changed"] == []
    token = _lease(client, daemon, sid)["token"]
    assert "Tracks waiting for you: 1" in _show(client, token)["content"][0]["text"]

    _compose(daemon, sid, COUNT_A, LIST_H)  # the same id now lists every song by its title
    shown = _show(client, token)
    assert SECRET not in json.dumps(shown)
    assert [b["id"] for b in shown["structuredContent"]["blocks"]] == []
    assert SECRET not in client.get(f"/spaces/{sid}/report/elsewhere").text  # the app's page agrees
    share = client.get(f"/spaces/{sid}/report/share").json()
    assert share["blocks"] == ["h"] and share["changed"] == ["h"]  # chosen, withheld until chosen again

    client.put(f"/spaces/{sid}/report/share", json={"blocks": ["h"]})  # a fresh decision on the list
    assert SECRET in _show(client, token)["content"][0]["text"]
    assert client.get(f"/spaces/{sid}/report/share").json()["changed"] == []


def test_a_rollback_or_an_edit_that_changes_a_shared_part_is_withheld_too(
    client: TestClient, daemon: Daemon
) -> None:
    sid = _channel(daemon)
    _compose(daemon, sid, COUNT_A, LIST_H)
    client.put(f"/spaces/{sid}/report/share", json={"blocks": ["h"], "fields": {"h": []}})
    token = _lease(client, daemon, sid)["token"]
    assert SECRET not in json.dumps(_show(client, token))
    # An edit that widens the list's fields under the same id
    current = client.get(f"/spaces/{sid}/report").json()["spec"]
    wider = {**LIST_H, "config": {"fields": ["title", "url"]}}
    edited = {**current, "blocks": [b if b["id"] != "h" else wider for b in current["blocks"]]}
    assert client.put(f"/spaces/{sid}/report/spec", json={"spec": edited}).status_code == 200
    assert client.get(f"/spaces/{sid}/report/share").json()["changed"] == ["h"]
    assert "example.test" not in json.dumps(_show(client, token))
    # A rollback to the layout it was shared on shows it again, as it was chosen
    versions = client.get(f"/spaces/{sid}/report/versions").json()["versions"]
    first = min(v["version"] for v in versions)
    assert client.post(f"/spaces/{sid}/report/versions/{first}/rollback").status_code == 200
    assert client.get(f"/spaces/{sid}/report/share").json()["changed"] == []
    assert [b["id"] for b in _show(client, token)["structuredContent"]["blocks"]] == ["h"]


def test_a_title_change_keeps_the_share(client: TestClient, daemon: Daemon) -> None:
    sid = _channel(daemon)
    _compose(daemon, sid, HEAD)
    client.put(f"/spaces/{sid}/report/share", json={"blocks": ["h"]})
    _compose(daemon, sid, {**HEAD, "title": "Songs to judge"})  # words only: the same figures
    token = _lease(client, daemon, sid)["token"]
    assert "Songs to judge: 1" in _show(client, token)["content"][0]["text"]
    assert client.get(f"/spaces/{sid}/report/share").json()["changed"] == []


def test_a_share_kept_before_meanings_withholds_every_part(client: TestClient, daemon: Daemon) -> None:
    sid = _channel(daemon)
    _compose(daemon, sid, COUNT_A, LIST_H)
    daemon.store.run(
        "INSERT INTO report_shares(space_id, blocks, fields, updated) VALUES (?,?,?,?)",
        (sid, json.dumps(["h"]), "{}", "2026-12-20T00:00:00Z"),
    )
    token = _lease(client, daemon, sid)["token"]
    assert SECRET not in json.dumps(_show(client, token))
    assert client.get(f"/spaces/{sid}/report/share").json()["changed"] == ["h"]


# --- a report-only lease ----------------------------------------------------------------------------


def test_a_report_only_lease_offers_the_report_and_nothing_else(client: TestClient, daemon: Daemon) -> None:
    sid = _channel(daemon)
    _compose(daemon, sid, HEAD)
    client.put(f"/spaces/{sid}/report/share", json={"blocks": []})  # nothing of the report is shared
    lease = _lease(client, daemon, sid, scope="report")
    assert lease["scope"] == "report"
    listed = _rpc(client, lease["token"], "tools/list").json()["result"]["tools"]
    assert [t["name"] for t in listed] == ["show_report"]
    for name, args in (("record_list", {"kind": "track"}), ("recall", {"query": "song"}), ("remember", {})):
        out = _rpc(client, lease["token"], "tools/call", {"name": name, "arguments": args}).json()["result"]
        assert out["isError"] is True and out["content"][0]["text"] == "There is no such tool here."
        assert SECRET not in json.dumps(out)
    assert SECRET not in json.dumps(_show(client, lease["token"]))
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


def test_the_scope_and_the_withheld_parts_are_in_both_contracts() -> None:
    ts = (Path(__file__).resolve().parents[1] / "apps/desktop/src/lib/contract.ts").read_text(
        encoding="utf-8"
    )
    union = re.search(r"export type LeaseScope =([^;]+);", ts)
    assert union and set(re.findall(r'"(\w+)"', union.group(1))) == set(typing.get_args(contracts.LeaseScope))
    for name, key, required in (
        ("McpLeaseAsk", "scope", False),
        ("McpLease", "scope", True),
        ("PlainLease", "scope", True),
        ("HostShare", "changed", True),
    ):
        body = re.search(rf"export interface {name} \{{(.*?)\n\}}", ts, re.S)
        assert body and re.search(rf"\n  {key}{'' if required else '[?]'}: ", body.group(1)), name
        assert key in getattr(contracts, name).__annotations__, name

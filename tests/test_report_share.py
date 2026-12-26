"""What an outside host may see, as the person chose: `show_report` (and the app's page about it) carries
only the parts and fields they share, and a plain MCP lease is listed and revoked, its next call refused."""

from __future__ import annotations

import json
from typing import Any

import pytest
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


# --- the parts and fields shared ---------------------------------------------------------------------


def test_until_she_chooses_the_whole_report_is_shared(client: TestClient, daemon: Daemon) -> None:
    sid = _channel(daemon)
    share = client.get(f"/spaces/{sid}/report/share").json()
    ids = [b["id"] for b in client.get(f"/spaces/{sid}/report").json()["spec"]["blocks"]]
    assert share == {"chosen": False, "blocks": ids, "fields": {}, "changed": []} and ids[:2] == [
        "d-creators",
        "d-queue",
    ]
    shown = _show(client, _lease(client, daemon, sid)["token"])
    assert SECRET in shown["content"][0]["text"]
    assert [b["id"] for b in shown["structuredContent"]["blocks"]] == share["blocks"]


def test_only_the_parts_and_fields_she_shares_reach_the_host(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    # the report says when it was read, and it is read twice here: at one time, or a second may pass between
    monkeypatch.setattr("athena.report.compose.now_iso", lambda: "2026-12-26T09:00:00Z")
    sid = _channel(daemon)
    token = _lease(client, daemon, sid)["token"]
    r = client.put(f"/spaces/{sid}/report/share", json={"blocks": ["d-creators"]})
    assert r.status_code == 200 and r.json() == {
        "chosen": True,
        "blocks": ["d-creators"],
        "fields": {},
        "changed": [],
    }
    shown = _show(client, token)  # the same lease: the next call reads the choice
    text = shown["content"][0]["text"]
    assert SECRET not in text and "Second Song" not in text and "Creators followed: 1" in text
    assert [b["id"] for b in shown["structuredContent"]["blocks"]] == ["d-creators"]
    assert SECRET not in json.dumps(shown)
    page = client.get(f"/spaces/{sid}/report/elsewhere").json()  # the app's page shows the same
    assert page["text"] == text and [b["id"] for b in page["view"]["blocks"]] == ["d-creators"]
    # The queue shared with no field: its count stays, its rows say nothing of the tracks.
    r = client.put(
        f"/spaces/{sid}/report/share", json={"blocks": ["d-queue", "d-creators"], "fields": {"d-queue": []}}
    )
    assert r.status_code == 200 and r.json()["fields"] == {"d-queue": []}
    shown = _show(client, token)
    assert [b["id"] for b in shown["structuredContent"]["blocks"]] == [
        "d-creators",
        "d-queue",
    ]  # the report's order
    queue = shown["structuredContent"]["blocks"][1]
    assert queue["rows"] == [] and SECRET not in json.dumps(shown)
    # Shared with its title, the rows come back.
    client.put(f"/spaces/{sid}/report/share", json={"blocks": ["d-queue"], "fields": {"d-queue": ["title"]}})
    assert SECRET in _show(client, token)["content"][0]["text"]
    # Back to the whole report.
    r = client.delete(f"/spaces/{sid}/report/share")
    assert r.status_code == 200 and not r.json()["chosen"]
    assert len(_show(client, token)["structuredContent"]["blocks"]) == len(
        client.get(f"/spaces/{sid}/report").json()["spec"]["blocks"]
    )


def test_a_part_added_later_is_not_shared_until_chosen(client: TestClient, daemon: Daemon) -> None:
    sid = _channel(daemon)
    client.put(f"/spaces/{sid}/report/share", json={"blocks": ["d-creators"]})
    from athena.report import compose
    from report_kit import Fake, answer, block

    mine = block("mine", "list", "Every song", 12, binding={"kind": "track"}, config={"fields": ["title"]})
    stat = block("h", "stat", "Followed", 4, binding={"kind": "creator", "filter": {"followed": True}})
    compose.compose(daemon, Fake([json.dumps({**answer(mine), "blocks": [stat, mine]})]), sid)
    shown = _show(client, _lease(client, daemon, sid)["token"])
    assert shown["structuredContent"]["blocks"] == [] and SECRET not in json.dumps(shown)


def test_a_share_is_refused_in_plain_words(client: TestClient, daemon: Daemon) -> None:
    sid = _channel(daemon)

    def share(body: Any) -> Any:
        return client.put(f"/spaces/{sid}/report/share", json=body)

    assert share({"blocks": "d-queue"}).json()["reason"] == "send blocks as a list of block ids"
    assert share({"blocks": ["d-nope"]}).json()["reason"] == "there is no block “d-nope” on this report"
    r = share({"blocks": ["d-creators"], "fields": {"d-queue": ["title"]}})
    assert r.json()["reason"] == "“d-queue” is not shared, so it has no fields to choose"
    r = share({"blocks": ["d-queue"], "fields": {"d-queue": ["genre"]}})
    assert r.status_code == 400 and r.json()["reason"] == "“d-queue” reads title, not genre"
    r = share({"blocks": ["d-creators"], "fields": {"d-creators": ["name"]}})
    assert r.json()["reason"] == "“d-creators” reads no fields, not name"
    assert share({"blocks": ["d-queue"], "fields": ["title"]}).status_code == 400
    assert client.get("/spaces/sp_nope/report/share").status_code == 404
    assert client.get(f"/spaces/{sid}/report/share").json()["chosen"] is False  # nothing was kept


def test_erasing_a_project_forgets_its_share(client: TestClient, daemon: Daemon) -> None:
    sid = _channel(daemon)
    client.put(f"/spaces/{sid}/report/share", json={"blocks": ["d-creators"]})
    assert daemon.store.query("SELECT COUNT(*) AS n FROM report_shares")[0]["n"] == 1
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

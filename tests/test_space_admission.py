"""Project admission (ADR 0060): an erased project leaves no lease that works, and a closed or erased
project starts no work through any door, while what it keeps still reads."""

from __future__ import annotations

from typing import Any

import pytest
from starlette.testclient import TestClient

from agents_kit import connect, rpc
from agents_kit import project as agent_project
from athena import mcp
from athena.app import Daemon
from report_kit import Fake, track
from report_kit import project as report_project
from twins_kit import World, url

GOAL = "Get Lumen Vale's yes to feature 'Glass Harbor'"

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


# --- P1: one admission check --------------------------------------------------------------------------


def _close(client: TestClient, space: str) -> None:
    for to in ("delivered", "closed"):
        r = client.post(f"/spaces/{space}/phase", json={"phase": to})
        assert r.status_code == 200, r.text


def _refused(r: Any, word: str = "space_closed") -> str:
    assert r.status_code == (409 if word == "space_closed" else 404), r.text
    assert r.json()["error"] == word
    reason: str = r.json()["reason"]
    return reason


def test_a_closed_projects_twin_neither_rehearses_nor_goes_live(daemon: Daemon, client: TestClient) -> None:
    world = World(daemon, client)
    twin_id = world.create()
    world.play(twin_id)
    world.stream(twin_id, "twin_rehearse", {"goal": GOAL})  # rehearsed once while open
    space = daemon.twins.row(twin_id)["space_id"]
    daemon.connectors.set_writes("gmail", False)
    _close(client, space)
    before = len(world.provider.seen)
    r = client.post(url("twin_rehearse", twin_id), json={"goal": GOAL})
    assert "starts nothing new" in _refused(r)
    r = client.post(url("twin_golive", twin_id), json={})
    assert "cannot go live" in _refused(r)
    assert "starts nothing new" in _refused(client.get(url("twin_preview", twin_id)))  # a model call
    assert world.provider.seen[before:] == []  # not one Notion append, no account touched
    assert daemon.connectors.connection("gmail")["writes"] is False
    assert world.get(twin_id)["state"] != "live"  # what it keeps still reads


def test_a_closed_project_composes_no_report_and_its_report_still_reads(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    from athena.report import compose

    sid = report_project(daemon)
    track(daemon, sid, 1)
    built: list[object] = []
    monkeypatch.setattr("athena.engine.build_engine", lambda *_a, **_k: built.append(1) or Fake())
    shaped: list[str] = []
    monkeypatch.setattr(compose, "on_records_changed", lambda _d, _e, s, *_r: shaped.append(s) or True)
    _close(client, sid)
    assert "no report is composed" in _refused(client.post(f"/spaces/{sid}/report/compose"))
    assert built == []  # refused before any engine
    assert daemon.records.on_change is not None
    daemon.records.on_change(sid, "track", 0, 1)  # the shape trigger passes a closed project by
    assert shaped == []
    assert client.get(f"/spaces/{sid}/report").status_code == 200
    assert client.get(f"/spaces/{sid}/retention").status_code == 200
    assert client.get(f"/spaces/{sid}/report/share").status_code == 200
    assert sid in client.get("/export").text


def test_a_tool_call_is_admitted_again_at_dispatch(daemon: Daemon) -> None:
    """A lease checked at the door, then the project closed, erased or the lease revoked before the
    call is dispatched: nothing runs and nothing is written."""
    closed = daemon.spaces.create({"name": "Closed"})["id"]
    erased = daemon.spaces.create({"name": "Erased"})["id"]
    revoked = daemon.spaces.create({"name": "Revoked"})["id"]
    held = {s: daemon.mcp.mint(s, plain=True) for s in (closed, erased, revoked)}
    daemon.spaces.set_phase(closed, "delivered")
    daemon.spaces.set_phase(closed, "closed")
    daemon.spaces.erase(erased)
    plain_id = held[revoked].plain_id
    assert plain_id is not None
    daemon.mcp.revoke_plain(revoked, plain_id)
    said = {
        closed: "This project is closed, so no tool runs in it",
        erased: "that project is not there",
        revoked: "this lease has ended",
    }
    for space, lease in held.items():
        out = mcp.call_tool(daemon, lease, "remember", {"text": "Mara prefers calls after 10"})
        assert out["isError"] is True and said[space] in out["content"][0]["text"], out
        assert daemon.store.query("SELECT COUNT(*) FROM memory WHERE space_id = ?", (space,))[0][0] == 0


def test_an_open_projects_lease_still_runs_its_tools(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Open"})["id"]
    token = _plain(client, daemon, space)
    r = _call(client, token, "remember", text="Mara prefers calls after 10")
    assert r.status_code == 200 and r.json()["result"]["isError"] is False
    assert daemon.store.query("SELECT COUNT(*) FROM memory WHERE space_id = ?", (space,))[0][0] == 1

"""The door of a connected app, `POST /links/mcp` (spark llm-tooling-wiring): whose token opens it, the
tools it offers, what each read holds back, and the two that change something."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import ROUTES
from athena.links import offer
from links_kit import ALL, Engine, data, decide, linked, post, refusal, text, tool, use
from records_kit import project as keeps
from routines_kit import kind, watch_of


def spaces(daemon: Daemon) -> tuple[str, str]:
    return (
        daemon.spaces.create({"name": "Album", "brief": "The brief is private"})["id"],
        daemon.spaces.create({"name": "Hidden"})["id"],
    )


def test_only_a_links_own_token_opens_the_door_and_it_opens_nothing_else(
    client: TestClient, daemon: Daemon
) -> None:
    space, _ = spaces(daemon)
    link_id, token = linked(client, daemon)
    daemon.mcp_url = "http://127.0.0.1:9/mcp"
    lease = client.post("/mcp/lease", json={"space_id": space}).json()["token"]
    agent = client.post(f"/spaces/{space}/agents", json={"label": "Agent"}).json()["token"]
    others = ("t", lease, agent, "", link_id, f"{link_id}.", f"{link_id}.wrong", token[:-1], "é.x")
    for other in others:
        body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
        header = {"Authorization": f"Bearer {other}".encode()}
        got = client.post("/links/mcp", json=body, headers=header)  # type: ignore[arg-type]
        assert got.status_code == 401, other
        assert token not in got.text
    bare = TestClient(client.app)
    assert bare.post("/links/mcp", json={}).status_code == 401
    mine = {"Authorization": f"Bearer {token}"}
    for path in ("/links", "/spaces", "/cards", "/mcp", f"/links/{link_id}/config", "/ledger"):
        assert client.get(path, headers=mine).status_code == 401, path
    assert client.delete(f"/links/{link_id}", headers=mine).status_code == 401
    assert client.post("/mcp", json={}, headers=mine).status_code == 401
    assert client.post("/links/mcp?token=t", json={}, headers={"Authorization": "x"}).status_code == 401
    assert client.get("/links/mcp", headers=mine).status_code == 405


def test_it_speaks_the_protocol(client: TestClient, daemon: Daemon) -> None:
    _, token = linked(client, daemon, tools=["projects_list"])
    params = {"protocolVersion": "2025-03-26", "clientInfo": {"name": "claude-ai\u200b"}}
    hello = post(client, token, "initialize", params).json()["result"]
    assert hello["protocolVersion"] == "2025-03-26" and hello["serverInfo"]["name"] == "athena"
    [link] = client.get("/links").json()["links"]
    assert link["client"] == "claude-ai" and link["label"] == "Claude"
    mine = {"Authorization": f"Bearer {token}"}
    note = {"jsonrpc": "2.0", "method": "notifications/initialized"}
    assert client.post("/links/mcp", json=note, headers=mine).status_code == 202
    assert client.post("/links/mcp", content=b"{", headers=mine).json()["error"]["code"] == -32700
    assert client.post("/links/mcp", json=[], headers=mine).json()["error"]["code"] == -32600
    assert client.post("/links/mcp", content=b"[" * 300_000, headers=mine).status_code == 413
    assert post(client, token, "resources/list").json()["error"]["code"] == -32601
    assert post(client, token, "ping").json()["result"] == {}


def test_the_tools_are_the_ticked_ones_and_no_others(client: TestClient, daemon: Daemon) -> None:
    assert list(offer.TOOLS) == ALL and set(offer.WORDS) == set(ALL)
    assert ROUTES["link_mcp"] == "/links/mcp"
    space, _ = spaces(daemon)
    ticked = ["card_status", "projects_list"]
    _, token = linked(client, daemon, tools=ticked)
    listed = post(client, token, "tools/list").json()["result"]["tools"]
    assert [t["name"] for t in listed] == ["projects_list", "card_status"]
    said = {
        refusal(tool(client, token, name, space_id=space, text="hi"))
        for name in ("ask_athena", "recall", "remember", "app_fetch", "nothing")
    }
    assert said == {"Refused: This app was not given a tool by that name."}
    assert daemon.conversation.list(space, 5) == []


def test_arguments_are_checked(client: TestClient, daemon: Daemon) -> None:
    space, _ = spaces(daemon)
    _, token = linked(client, daemon)
    assert "takes only" in refusal(tool(client, token, "projects_list", all=True))
    assert "Send space_id" in refusal(tool(client, token, "show_report"))
    assert "Send text" in refusal(tool(client, token, "ask_athena", space_id=space, text=["x"]))
    assert "over 8000" in refusal(tool(client, token, "ask_athena", space_id=space, text="x" * 8001))
    assert post(client, token, "tools/call", {"name": 3}).json()["error"]["code"] == -32602


def test_the_reads_name_things_and_hold_the_rest_back(client: TestClient, daemon: Daemon) -> None:
    space, hidden = spaces(daemon)
    daemon.memory.write_fact(space, "The secret fact")
    daemon.conversation.append(space, "person", "The secret question")
    daemon.gate.file(space, "app_act", {"tool": "secret_tool", "path": "C:/secret"}, "Run secret words")
    daemon.gate.file(hidden, "propose_brief", {"brief": "secret"}, "Set the brief to secret")
    daemon.gate.file("", "remember", {"text": "secret"}, "Keep this fact? secret")
    _, token = linked(client, daemon, space_ids=[space])
    own = tool(client, token, "project_propose", name="New one", purpose="To try")["structuredContent"]

    projects = tool(client, token, "projects_list")
    assert data(projects) == {"projects": [{"id": space, "name": "Album", "state": "active"}]}
    cards = tool(client, token, "cards_waiting")
    found = cards["structuredContent"]["cards"]
    assert [(c["what"], c.get("project_id")) for c in found] == [
        ("Starting a project a connected app asked for", None),
        ("An app's tool that may change something", space),
    ]
    assert found[0]["id"] == own["card_id"]
    routines = tool(client, token, "routines_list")
    for answer in (projects, cards, routines):
        assert "secret" not in json.dumps(answer).lower() and "private" not in json.dumps(answer)
        assert "Hidden" not in json.dumps(answer) and hidden not in json.dumps(answer)


def test_a_refusal_does_not_say_whether_the_project_exists(client: TestClient, daemon: Daemon) -> None:
    space, hidden = spaces(daemon)
    shut = daemon.spaces.create({"name": "Shut"})["id"]
    routine_hidden = watch_of(daemon, keeps(daemon))
    _, token = linked(client, daemon, space_ids=[space, shut])
    daemon.spaces.set_phase(shut, "delivered")
    daemon.spaces.set_phase(shut, "closed")
    for name, extra in (("show_report", {}), ("ask_athena", {"text": "hi"})):
        said = {
            refusal(tool(client, token, name, space_id=i, **extra)) for i in (hidden, "sp_none", shut, "core")
        }
        assert len(said) == 1
    said = {refusal(tool(client, token, "routine_run", routine_id=i)) for i in (routine_hidden, "rtn_none")}
    assert len(said) == 1
    assert [p["id"] for p in tool(client, token, "projects_list")["structuredContent"]["projects"]] == [space]


def test_the_report_shows_what_the_person_shares(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    from athena import mcp_views
    from report_kit import channel

    # both are read in one second, since each says when it was read
    monkeypatch.setattr("athena.report.compose.now_iso", lambda: "2026-12-26T09:00:00Z")
    space, _ = spaces(daemon)
    channel = channel(daemon)
    _, token = linked(client, daemon)
    assert "keeps no report" in refusal(tool(client, token, "show_report", space_id=space))
    whole = tool(client, token, "show_report", space_id=channel)
    shown = mcp_views.call(daemon, channel, "show_report")
    assert text(whole) == text(shown) and "Views" in text(whole)
    assert data(whole).keys() == shown["structuredContent"].keys()
    mcp_views.set_share(daemon, channel, {"blocks": ["who"]})
    part = tool(client, token, "show_report", space_id=channel)
    assert [b["id"] for b in part["structuredContent"]["blocks"]] == ["who"]


def test_a_card_is_told_only_to_the_link_that_caused_it(client: TestClient, daemon: Daemon) -> None:
    space, _ = spaces(daemon)
    _, token = linked(client, daemon)
    _, other = linked(client, daemon, "Other")
    theirs = daemon.gate.file(space, "propose_brief", {"brief": "x"}, "Set the brief")["id"]
    mine = tool(client, token, "project_propose", name="N", purpose="P")["structuredContent"]["card_id"]
    unknown = tool(client, token, "card_status", card_id=theirs)
    assert data(unknown) == {"card_id": theirs, "state": "unknown"}
    assert tool(client, other, "card_status", card_id=mine)["structuredContent"]["state"] == "unknown"
    assert tool(client, token, "card_status", card_id=mine)["structuredContent"]["state"] == "waiting"
    decide(client, mine, "decline")
    assert tool(client, token, "card_status", card_id=mine)["structuredContent"]["state"] == "declined"


def test_a_proposed_project_exists_only_once_signed_and_connects_nothing(
    client: TestClient, daemon: Daemon
) -> None:
    space, _ = spaces(daemon)
    _, token = linked(client, daemon, space_ids=[space])
    asked = tool(client, token, "project_propose", name=" Re\u202emixes ", purpose="Remix\nthe album")
    card = daemon.gate.get(asked["structuredContent"]["card_id"])
    assert card["action"] == "project_start" and card["space_id"] == ""
    assert card["label"] == (
        'Claude asks: Start the project "Remixes", with the brief "Remix the album" '
        "and nothing connected to it"
    )
    assert len(daemon.spaces.list()) == 2 and "only once the person signs" in text(asked)
    assert decide(client, card["id"])["outcome"] == "Started the project Remixes."
    [new] = [s for s in daemon.spaces.list() if s["name"] == "Remixes"]
    assert (
        new["brief"] == "Remix the album"
        and new["apps"] == []
        and daemon.store.query("SELECT * FROM apps") == []
    )
    decide(client, card["id"])  # signed again: the same answer, no second project
    assert len(daemon.spaces.list()) == 3
    # A link that names its projects does not gain the new one.
    assert [p["id"] for p in tool(client, token, "projects_list")["structuredContent"]["projects"]] == [space]


def test_a_start_that_finds_the_project_made_does_not_make_it_twice(tmp_path: Path) -> None:
    daemon = Daemon.open(tmp_path)
    from athena.server import create_app

    client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
    _, token = linked(client, daemon)
    card_id = tool(client, token, "project_propose", name="N", purpose="P")["structuredContent"]["card_id"]
    whole = daemon.gate._close

    def cut(*_a: Any, **_k: Any) -> Any:
        raise KeyboardInterrupt

    daemon.gate._close = cut  # type: ignore[method-assign]  # the app stops right after the project is made
    with pytest.raises(BaseException):  # noqa: B017
        daemon.gate.resolve(card_id, "approve")
    daemon.gate._close = whole  # type: ignore[method-assign]
    daemon.store.close()
    daemon = Daemon.open(tmp_path)
    try:
        assert daemon.gate.get(card_id)["state"] == "approved" and len(daemon.spaces.list()) == 1
    finally:
        daemon.store.close()


def test_a_routine_runs_when_it_is_on_and_free(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    ran: list[str] = []

    def work(ctx: Any) -> None:
        ran.append(ctx.space_id)
        daemon.gate.file(ctx.space_id, "propose_brief", {"brief": "b"}, "A card of the routine's")

    kind(monkeypatch, work)
    space = keeps(daemon)
    routine_id = watch_of(daemon, space)
    _, token = linked(client, daemon)
    [listed] = [
        r
        for r in tool(client, token, "routines_list")["structuredContent"]["routines"]
        if r["id"] == routine_id
    ]
    assert listed["project_id"] == space and listed["state"] == "on"
    went = tool(client, token, "routine_run", routine_id=routine_id)
    assert went["isError"] is False and went["structuredContent"]["outcome"] == "ran" and ran == [space]
    [card] = daemon.gate.list("waiting")
    assert card["label"] == "A card of the routine's"  # as always: the routine's own, not the app's

    before = len(daemon.routines.runs(routine_id))
    with daemon.busy.chat(space):
        assert "try again in a minute" in refusal(tool(client, token, "routine_run", routine_id=routine_id))
    assert daemon.routines.claim(routine_id)
    assert "running already" in refusal(tool(client, token, "routine_run", routine_id=routine_id))
    daemon.routines.release(routine_id)
    daemon.routines.change(routine_id, {"state": "paused"})
    assert "is paused" in refusal(tool(client, token, "routine_run", routine_id=routine_id))
    assert len(daemon.routines.runs(routine_id)) == before and ran == [space]


def test_every_tool_says_its_words_in_the_structured_part_too(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    from athena.peer import check
    from peer_kit import host
    from report_kit import channel

    # another computer that is connected, in the shapes it answers in
    daemon.peers = peers = host(tmp_path / "peer")
    peers.registry.admit(
        "dev_bbbbbbbbbbbb", name="Laptop", kind="pc", grants=["chat"], token="x" * 30, expires_days=None
    )
    view = {"state": "waiting_there", "name": "Laptop", "expires_at": "2026-12-30T10:30:00+00:00"}
    monkeypatch.setattr(peers.connecting, "start", lambda _a=None: (200, {"ok": True, "connect": view}))
    monkeypatch.setattr(peers.connecting, "view", lambda: view)
    monkeypatch.setattr(check, "ask_there", lambda *_a, **_k: check.Told("All quiet there."))
    monkeypatch.setattr(peers.presence, "said", lambda _id: {"wire": 1})
    lines = [{"what": "hello_out", "state": "works"}]
    monkeypatch.setattr(check, "run", lambda *_a: (200, {"ok": True, "lines": lines}))
    kind(monkeypatch, lambda _ctx: None)
    use(monkeypatch, Engine("Nine songs so far."))
    space = channel(daemon)
    routine_id = watch_of(daemon, space)
    _, token = linked(client, daemon)
    asked = tool(client, token, "project_propose", name="New", purpose="To try")
    calls: dict[str, dict[str, Any]] = {
        "projects_list": {},
        "cards_waiting": {},
        "routines_list": {},
        "show_report": {"space_id": space},
        "ask_athena": {"space_id": space, "text": "How far?"},
        "routine_run": {"routine_id": routine_id},
        "card_status": {"card_id": data(asked)["card_id"]},
        "devices_list": {},
        "device_connect": {},
        "device_connect_status": {},
        "device_message": {"computer": "Laptop", "text": "How are you?"},
        "device_check": {"computer": "Laptop"},
    }
    assert {*calls, "project_propose"} == set(ALL)
    said = {name: tool(client, token, name, **args) for name, args in calls.items()}
    said["project_propose"] = asked
    expect = {
        "projects_list": "active",
        "cards_waiting": "Starting a project a connected app asked for",
        "routines_list": "never run",
        "show_report": "Creators followed",
        "ask_athena": "Nine songs so far.",
        "routine_run": "ran.",
        "project_propose": "only once the person signs",
        "card_status": "still waits for the person's signature",
        "devices_list": "Laptop",
        "device_connect": "Approve it there",
        "device_connect_status": "Approve it there",
        "device_message": "All quiet there.",
        "device_check": "This computer reaches Laptop: works",
    }
    for name, words in expect.items():
        assert not said[name]["isError"], text(said[name])
        assert words in said[name]["structuredContent"]["said"], name


def test_a_failure_inside_names_nothing(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, token = linked(client, daemon)

    def broken() -> Any:
        raise RuntimeError("C:/secret/path")

    monkeypatch.setattr(daemon.spaces, "list", broken)
    said = refusal(tool(client, token, "projects_list"))
    assert "secret" not in said and "Something went wrong in Athena" in said


def test_no_link_holds_unattended_calls(client: TestClient, daemon: Daemon) -> None:
    got = client.post("/links", json={"label": "C", "tools": ["projects_list"], "ceiling": {"max_calls": 9}})
    decide(client, got.json()["card_id"])
    assert "ceiling" not in got.json()
    assert daemon.mcp.agents() == [] and daemon.store.query("SELECT * FROM agent_leases") == []

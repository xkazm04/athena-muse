"""Connected apps, their life (spark llm-tooling-wiring): made, signed, declined, revoked, kept over a
restart, erased with the projects they name, and where the token is and is not."""

from __future__ import annotations

import json
import re
import threading
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.connectors.seal import SealUnavailable
from athena.links import sealed
from athena.links.store import ASKS_DAY, ASKS_HOUR, CARDS_DAY, CARDS_WAITING, RUNS_HOUR, Held, Links
from athena.server import create_app
from links_kit import ALL, data, decide, linked, made, post, refusal, text, token_of, tool


def heard(daemon: Daemon) -> list[str]:
    out: list[str] = []
    daemon.events.listen(lambda e: out.append(e["type"]))
    return out


def test_a_link_waits_for_its_card_and_the_card_says_what_it_may_do(
    client: TestClient, daemon: Daemon
) -> None:
    album = daemon.spaces.create({"name": "Album"})["id"]
    tour = daemon.spaces.create({"name": "Tour"})["id"]
    events = heard(daemon)
    link = made(client, tools=["ask_athena", "projects_list"], space_ids=[album, tour, album])
    assert link["state"] == "waiting" and link["space_ids"] == [album, tour]
    assert link["tools"] == ["projects_list", "ask_athena"]
    card = daemon.gate.get(link["card_id"])
    assert card["action"] == "link_grant" and card["space_id"] == ""
    assert card["label"] == (
        "Let Claude reach Athena until you revoke it. In Album and Tour, it may: see your projects' names; "
        "ask Athena, who answers from a project's conversation, memory, records and apps. "
        "What it reads goes to the company that makes the app."
    )
    assert "links" in events
    token = token_of(daemon, link["id"])
    for name in ("projects_list", "ask_athena"):
        assert "not signed this connection yet" in refusal(tool(client, token, name))
    assert "last_used" not in client.get("/links").json()["links"][0]

    del events[:]
    assert decide(client, link["card_id"])["outcome"] == "Claude is connected until you revoke it."
    assert "links" in events
    [now] = client.get("/links").json()["links"]
    assert now["state"] == "active" and "card_id" not in now
    assert tool(client, token, "projects_list")["isError"] is False
    [used] = client.get("/links").json()["links"]
    assert used["last_used"]


def test_every_project_is_said_as_now_and_later(client: TestClient, daemon: Daemon) -> None:
    link = made(client, tools=["projects_list"])
    assert "space_ids" not in link
    assert "In every project you have now or start later" in daemon.gate.get(link["card_id"])["label"]
    decide(client, link["card_id"])
    later = daemon.spaces.create({"name": "Later"})["id"]
    found = tool(client, token_of(daemon, link["id"]), "projects_list")["structuredContent"]["projects"]
    assert [p["id"] for p in found] == [later]


@pytest.mark.parametrize("body", [
    None,
    [],
    {"tools": ["projects_list"]},
    {"label": "   ", "tools": ["projects_list"]},
    {"label": "\u202e\u200b", "tools": ["projects_list"]},
    {"label": "x" * 41, "tools": ["projects_list"]},
    {"label": "Claude", "tools": []},
    {"label": "Claude", "tools": ["recall"]},
    {"label": "Claude", "tools": "projects_list"},
    {"label": "Claude", "tools": ["projects_list"], "space_ids": []},
    {"label": "Claude", "tools": ["projects_list"], "space_ids": None},
    {"label": "Claude", "tools": ["projects_list"], "space_ids": [""]},
    {"label": "Claude", "tools": ["projects_list"], "space_ids": ["sp_none"]},
])  # fmt: skip
def test_a_body_that_does_not_read_connects_nothing(client: TestClient, daemon: Daemon, body: Any) -> None:
    assert client.post("/links", json=body).status_code in (400, 404)
    assert client.get("/links").json() == {"links": []} and daemon.gate.list() == []


def test_a_name_holds_no_hidden_characters_and_is_used_once(client: TestClient) -> None:
    assert made(client, "Cla\u200bude\u202e\n Desktop")["label"] == "Claude Desktop"
    again = client.post("/links", json={"label": "claude desktop", "tools": ["projects_list"]})
    assert again.status_code == 400 and "connected already" in again.json()["reason"]


def test_a_closed_project_is_not_connected(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Done"})["id"]
    daemon.spaces.set_phase(space, "delivered")
    daemon.spaces.set_phase(space, "closed")
    got = client.post("/links", json={"label": "C", "tools": ["projects_list"], "space_ids": [space]})
    assert got.status_code == 409


def test_at_most_eight_and_a_revoked_one_makes_room(client: TestClient, daemon: Daemon) -> None:
    ids = [made(client, f"App {n}")["id"] for n in range(8)]
    full = client.post("/links", json={"label": "Ninth", "tools": ["projects_list"]})
    assert full.status_code == 400 and full.json()["reason"].startswith("8 apps are connected already")
    client.delete(f"/links/{ids[0]}")
    made(client, "Ninth")


@pytest.mark.parametrize("via", ["window", "device", "delete"])
def test_declining_removes_the_link(client: TestClient, daemon: Daemon, via: str) -> None:
    link = made(client)
    token = token_of(daemon, link["id"])
    if via == "window":
        decide(client, link["card_id"], "decline")
    elif via == "device":  # a paired device decides through the gate itself
        daemon.gate.resolve(link["card_id"], "decline")
    else:
        gone = client.delete(f"/links/{link['id']}").json()
        assert gone["state"] == "revoked" and "card_id" not in gone
        assert daemon.gate.get(link["card_id"])["state"] == "declined"
    assert client.get("/links").json() == {"links": []}
    assert post(client, token, "tools/list").status_code == 401
    assert sealed.get(daemon.links.seal(), link["id"]) is None
    assert client.get(f"/links/{link['id']}/config").status_code == 404


def test_revoking_refuses_the_next_call_and_destroys_the_token(client: TestClient, daemon: Daemon) -> None:
    link_id, token = linked(client, daemon)
    assert tool(client, token, "projects_list")["isError"] is False
    events = heard(daemon)
    gone = client.delete(f"/links/{link_id}").json()
    assert gone["state"] == "revoked" and gone["revoked"] and "links" in events
    assert post(client, token, "tools/call", {"name": "projects_list"}).status_code == 401
    assert sealed.get(daemon.links.seal(), link_id) is None
    assert daemon.store.query("SELECT token_sha256 FROM links")[0][0] == ""
    assert client.delete(f"/links/{link_id}").json() == gone  # again is the same answer
    [listed] = client.get("/links").json()["links"]
    assert listed["state"] == "revoked"
    daemon.store.run("UPDATE links SET revoked = '2026-01-01T00:00:00Z'")
    assert client.get("/links").json() == {"links": []}  # listed for a day, then left out
    assert client.delete("/links/lnk_000000000000").status_code == 404


def test_a_card_signed_after_the_link_went_allows_nothing(client: TestClient, daemon: Daemon) -> None:
    link = made(client)
    daemon.store.run("DELETE FROM links")
    card = decide(client, link["card_id"])
    assert card["state"] == "superseded" and "nothing was allowed" in card["outcome"]


def test_a_restart_keeps_the_link_and_its_counts(tmp_path: Path) -> None:
    def opened() -> tuple[Daemon, TestClient]:
        d = Daemon.open(tmp_path)
        return d, TestClient(create_app(d, token="t"), headers={"Authorization": "Bearer t"})

    daemon, client = opened()
    link_id, token = linked(client, daemon)
    first = tool(client, token, "project_propose", name="Album", purpose="An album by May")
    waiting = made(client, "Other")
    # The app closed between the decline and the link's removal.
    daemon.store.run("UPDATE cards SET state = 'declined' WHERE id = ?", (waiting["card_id"],))
    daemon.store.close()

    daemon, client = opened()
    try:
        [link] = client.get("/links").json()["links"]
        assert link["id"] == link_id and link["state"] == "active"
        card_id = first["structuredContent"]["card_id"]
        assert tool(client, token, "card_status", card_id=card_id)["structuredContent"]["state"] == "waiting"
        for n in range(CARDS_WAITING - 1):
            assert not tool(client, token, "project_propose", name=f"P{n}", purpose="x")["isError"]
        assert "already wait" in refusal(tool(client, token, "project_propose", name="P9", purpose="x"))
        assert sealed.get(daemon.links.seal(), waiting["id"]) is None
        # The token is in no file the daemon keeps, and in no answer it gives.
        for path in tmp_path.rglob("*"):
            if path.is_file():
                assert token.encode() not in path.read_bytes(), path.name
        for route in ("/links", f"/links/{link_id}/config", "/cards"):
            assert token.partition(".")[2] not in client.get(route).text
    finally:
        daemon.store.close()


def test_the_settings_to_paste_start_the_bridge_and_hold_no_secret(tmp_path: Path) -> None:
    import tomllib

    daemon = Daemon.open(tmp_path / "data é 'x'")
    try:
        client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
        link_id, token = linked(client, daemon)
        got = client.get(f"/links/{link_id}/config").json()
        desktop = json.loads(got["claude_desktop"])["mcpServers"]["athena"]
        codex = tomllib.loads(got["chatgpt"])["mcp_servers"]["athena"]
        assert set(desktop) == {"command", "args"} and codex["tool_timeout_sec"] == 600
        for entry in (desktop, codex):
            assert Path(entry["command"]).is_file()
            assert entry["args"][:5] == ["-I", "-m", "athena.link_bridge", "--link", link_id]
            assert Path(entry["args"][6]) == (tmp_path / "data é 'x'").resolve()
        # Claude Code's is one line for PowerShell: the quote in the folder's name is doubled, and the
        # dashes are quoted, for a bare pair is lost where `claude` is a script
        code = got["claude_code"]
        assert code.startswith("claude mcp add --scope user athena '--' '") and "\n" not in code
        read = [a.replace("''", "'") for a in re.findall(r"'((?:[^']|'')*)'", code)]
        assert read == ["--", desktop["command"], *desktop["args"]]
        assert token.partition(".")[2] not in json.dumps(got) and '"t"' not in json.dumps(got)
    finally:
        daemon.store.close()


def test_a_key_store_that_will_not_open_connects_nothing(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    def shut(_dir: object) -> Any:
        raise SealUnavailable("locked")

    monkeypatch.setattr(sealed, "seal_for", shut)
    got = client.post("/links", json={"label": "Claude", "tools": ALL})
    assert got.status_code == 400 and "key store" in got.json()["reason"]
    assert client.get("/links").json() == {"links": []} and daemon.gate.list() == []


def test_erasing_a_project_takes_it_off_the_links_and_never_widens_one(
    client: TestClient, daemon: Daemon
) -> None:
    gone = daemon.spaces.create({"name": "Secret album"})["id"]
    stays = daemon.spaces.create({"name": "Tour"})["id"]
    only, only_token = linked(client, daemon, "Only", space_ids=[gone])
    both, both_token = linked(client, daemon, "Both", space_ids=[gone, stays])
    asked = tool(client, both_token, "project_propose", name="Remixes", purpose="Remix the album")
    card_id = asked["structuredContent"]["card_id"]
    assert decide(client, card_id)["outcome"] == "Started the project Remixes."
    [remixes] = [s["id"] for s in daemon.spaces.list() if s["name"] == "Remixes"]

    assert client.delete(f"/spaces/{gone}").status_code == 200
    assert client.delete(f"/spaces/{remixes}").status_code == 200
    links = {x["id"]: x for x in client.get("/links").json()["links"]}
    assert links[only]["space_ids"] == [] and links[both]["space_ids"] == [stays]
    assert data(tool(client, only_token, "projects_list")) == {"projects": []}
    assert "no such project" in refusal(tool(client, only_token, "ask_athena", space_id=stays, text="hi"))
    assert [p["id"] for p in tool(client, both_token, "projects_list")["structuredContent"]["projects"]] == [
        stays
    ]
    # Neither the erased projects' ids nor their words are left in what the links kept.
    for table in ("links", "link_uses", "cards", "receipts"):
        kept = json.dumps([list(r) for r in daemon.store.query(f"SELECT * FROM {table}")])
        for word in (gone, remixes, "Secret album", "Remixes", "Remix the album"):
            assert word not in kept, (table, word)
    assert daemon.gate.get(card_id)["state"] == "approved"


def held(link_id: str = "lnk_a") -> Held:
    return Held(link_id, "Claude", tuple(ALL), None, True, None, None)


def test_the_limits_count_over_a_rolling_window(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    from athena.errors import ApiError

    links: Links = daemon.links
    start = clock.now()
    at = [start]
    monkeypatch.setattr(clock, "now", lambda: at[0])
    monkeypatch.setattr(clock, "now_iso", lambda: clock.iso(at[0]))
    monkeypatch.setattr("athena.gate.now_iso", lambda: clock.iso(at[0]))

    for _ in range(RUNS_HOUR):
        links.spend(held(), "run", "sp_1")
    with pytest.raises(ApiError, match="runs in an hour"):
        links.spend(held(), "run", "sp_1")
    asks = 0
    while asks < ASKS_DAY:
        for _ in range(ASKS_HOUR):
            links.spend(held(), "ask", "sp_1")
            asks += 1
        with pytest.raises(ApiError, match="questions in"):
            links.spend(held(), "ask", "sp_1")
        links.spend(held("lnk_b"), "ask", "sp_1")  # another link has its own
        at[0] += timedelta(hours=1, seconds=1)
    with pytest.raises(ApiError, match="questions in a day"):
        links.spend(held(), "ask", "sp_1")
    at[0] = start + timedelta(days=1, seconds=1)
    links.spend(held(), "ask", "sp_1")


def test_the_card_limits(client: TestClient, daemon: Daemon) -> None:
    _, token = linked(client, daemon)
    for n in range(CARDS_DAY):
        made_card = tool(client, token, "project_propose", name=f"P{n}", purpose="x")
        assert not made_card["isError"], text(made_card)
        decide(client, made_card["structuredContent"]["card_id"], "decline")  # deciding makes room
    assert "in a day" in refusal(tool(client, token, "project_propose", name="Late", purpose="x"))
    assert daemon.gate.list("waiting") == []


def test_one_ask_or_run_at_a_time_for_a_link_even_when_eight_come_at_once(daemon: Daemon) -> None:
    from athena.errors import ApiError

    daemon.store.run(
        "INSERT INTO links(id, label, tools, token_sha256, created, signed)"
        " VALUES ('lnk_a','C','[]','','','x')"
    )
    gate, done = threading.Barrier(8), threading.Event()
    went: list[str] = []

    def one() -> None:
        gate.wait(60)
        try:
            with daemon.links.asking(daemon, held(), "sp_1"):
                went.append("in")
                done.wait(60)
        except ApiError as e:
            went.append(e.error)
            if went.count("space_busy") == 7:
                done.set()

    workers = [threading.Thread(target=one) for _ in range(8)]
    for w in workers:
        w.start()
    for w in workers:
        w.join(10)
    assert sorted(went) == ["in", *["space_busy"] * 7]

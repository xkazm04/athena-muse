"""Leave with your data: a portable bundle of everything the person made, and never a secret."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import export, turn
from athena.app import Daemon
from athena.connectors.seal import FileSeal
from athena.contracts import EXPORT_SCHEMA
from athena.engine import TextDelta, ToolCall, Usage
from athena.keys import KeyStore
from athena.peer.listener import PeerHost
from athena.peer.overlay import Overlay
from athena.server import create_app, write_handshake
from athena.settings import DEFAULT_LOOK

MODEL_KEY = "sk-model-key-0000-SECRET-a"
NOTION_TOKEN = "ntn-connector-token-SECRET-b"
SESSION_TOKEN = "session-token-SECRET-c"
PAIR_TOKEN = "pairing-token-SECRET-d"
PEER_KEY = "peer-bearer-key-SECRET-e"
APP_TOKEN = "app-sealed-token-SECRET-f"
ARGV_KEY = "argv-api-key-SECRET-g"
URL_PASS = "url-password-SECRET-h"
URL_TOKEN = "url-query-token-SECRET-i"
STORED_KEY = "settings-row-key-SECRET-j"
CARD_TOKEN = "card-arg-token-SECRET-k"
CARD_ARGV = "card-argv-key-SECRET-l"
TWIN_TOKEN = "twin-refresh-token-SECRET-m"
RECORD_PASSWORD = "record-password-SECRET-n"
NEW_TABLE_SECRET = "a-newer-table-SECRET-o"
SECRETS = (
    MODEL_KEY,
    NOTION_TOKEN,
    SESSION_TOKEN,
    PAIR_TOKEN,
    PEER_KEY,
    APP_TOKEN,
    ARGV_KEY,
    URL_PASS,
    URL_TOKEN,
    STORED_KEY,
    CARD_TOKEN,
    CARD_ARGV,
    TWIN_TOKEN,
    RECORD_PASSWORD,
    NEW_TABLE_SECRET,
)


class Remembers:
    id = "scripted"
    model = "test"
    simulated = True
    cost_estimated = False

    def __init__(self) -> None:
        self.calls = 0

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.calls += 1
        if self.calls == 1:
            yield ToolCall("c1", "remember", {"text": "the launch is on the ninth"})
        else:
            yield TextDelta("Noted, the ninth.")

    def probe(self) -> Any:
        return {"ok": True}


@pytest.fixture
def home(tmp_path: Path) -> Iterator[tuple[Daemon, str, dict[str, str]]]:
    """A data folder with a project's whole life in it and a secret everywhere a secret can live."""
    daemon = Daemon.open(tmp_path)
    space = daemon.spaces.create({"name": "Launch", "brief": "ship the album"})["id"]
    list(turn.run_turn(daemon, Remembers(), "when is the launch?", space))  # type: ignore[arg-type]
    daemon.settings.set_look({"theme": "dark", "form": "glass"})
    daemon.settings.set_person({"name": "Sam"})
    daemon.settings.set_manner({"warmth": "warm"})
    daemon.settings.set_memory({"episode_days": 90})
    daemon.settings.set("engine", "scripted")
    daemon.settings.set("active_space_id", space)
    daemon.store.run(
        "INSERT INTO reports(space_id, version, spec, composed_at, by) VALUES (?, 1, ?, ?, 'athena')",
        (space, json.dumps({"title": "Launch", "blocks": [{"kind": "stat"}]}), "2026-12-01T00:00:00Z"),
    )
    twin_id = daemon.twins.create(space)
    daemon.twins.save("dials", twin_id, space, "warmth", {"value": 4, "source": "you"})
    daemon.twins.save("examples", twin_id, space, "e1", {"text": "Cheers, Sam", "channel": "gmail"})

    # --- the secrets --------------------------------------------------------------------------------
    KeyStore(tmp_path).save(MODEL_KEY)
    FileSeal(tmp_path / "connectors" / "sealed").seal("notion", NOTION_TOKEN)
    write_handshake(tmp_path, 1234, SESSION_TOKEN)
    up = Overlay("up", "127.0.0.1")
    peers = PeerHost(tmp_path / "peer", port=0, probe=lambda: up, seal=FileSeal(tmp_path / "peer" / "keys"))
    peers.registry.admit(
        "dev_aaaaaaaaaaaa", name="Phone", kind="phone", grants=["chat"], token=PAIR_TOKEN, expires_days=None
    )
    peers.keys.keep("dev_bbbbbbbbbbbb", "http://100.64.0.2:17491", PEER_KEY)
    peers.close()
    daemon.store.run(
        "INSERT INTO apps(app_id, space_id, kind, label, slug, address, argv, token_sealed, status, created) "
        "VALUES ('app_1', ?, 'mcp_stdio', 'Tool', 'tool', ?, ?, ?, 'ok', '2026-12-01T00:00:00Z')",
        (
            space,
            f"http://me:{URL_PASS}@127.0.0.1:9/mcp?token={URL_TOKEN}&mode=fast",
            json.dumps(["tool", "--api-key", ARGV_KEY]),
            APP_TOKEN,
        ),
    )
    daemon.settings.set("vault_key", STORED_KEY)  # a row another part might add one day
    daemon.gate.file(
        space, "add_app", {"kind": "mcp_stdio", "argv": ["x", CARD_ARGV], "token": CARD_TOKEN}, "Add a tool"
    )
    daemon.twins.save("channels", twin_id, space, "gmail", {"kind": "gmail", "refresh_token": TWIN_TOKEN})
    daemon.store.run(
        "INSERT INTO records(id, space_id, kind, key, rev, body, by, created) "
        "VALUES ('rec_1', ?, 'agreement', 'a1', 1, ?, 'person', '2026-12-01T00:00:00Z')",
        (space, json.dumps({"party": "Label Co", "portal": {"password": RECORD_PASSWORD}})),
    )
    daemon.store.run("CREATE TABLE seal_items (name TEXT, value TEXT)")
    daemon.store.run("INSERT INTO seal_items VALUES ('x', ?)", (NEW_TABLE_SECRET,))
    daemon.mcp_url = "http://127.0.0.1:1/mcp"
    live = daemon.agents.connect(daemon, space, {"label": "Claude"})  # its token lives in memory only
    plain = daemon.mcp.mint(space)
    yield daemon, space, {"agent": live["token"], "lease": plain.token}
    daemon.store.close()


def _never(made: Any, extra: dict[str, str]) -> None:
    text = json.dumps(made, ensure_ascii=False)
    leaked = [s for s in (*SECRETS, *extra.values()) if s in text]
    assert leaked == []


def test_the_bundle_carries_the_persons_data_and_no_secret(home: tuple[Daemon, str, dict[str, str]]) -> None:
    daemon, space, live = home
    assert daemon.data_dir is not None
    # The seeds are real: each secret sits in the data folder (a pairing token only as its fingerprint,
    # the model key encrypted when the system's seal took it, ADR 0033).
    disk = b"".join(p.read_bytes() for p in daemon.data_dir.rglob("*") if p.is_file()).decode("latin-1")
    sealed = KeyStore(daemon.data_dir).source() == "sealed"
    assert {s for s in SECRETS if s not in disk} == {PAIR_TOKEN, *([MODEL_KEY] if sealed else [])}
    made = export.from_folder(daemon.data_dir)
    _never(made, live)

    manifest = made["manifest"]
    assert (manifest["format"], manifest["schema"]) == ("athena-export", EXPORT_SCHEMA)
    assert manifest["sections"] == {k: len(v) for k, v in made["data"].items()}
    assert made["settings"] == {
        "look": {**DEFAULT_LOOK, "theme": "dark", "form": "glass"},
        "person": {"name": "Sam"},
        "manner": {"length": "brief", "warmth": "warm", "challenge": "sometimes", "checkins": "off"},
        "memory": {"episode_days": 90},
        "engine": "scripted",
        "active_space_id": space,
    }
    data = made["data"]
    assert [s["name"] for s in data["spaces"]] == ["Launch"]
    asked = data["turns"][0]
    assert [t["text"] for t in data["turns"]] == ["when is the launch?", "Noted, the ninth."]
    memory = {m["kind"]: m for m in data["memory"]}
    assert memory["fact"]["text"] == "the launch is on the ninth"
    assert memory["fact"]["by"] == "athena" and memory["fact"]["turn_id"] == asked["id"]
    assert memory["episode"]["text"].startswith("Person: when is the launch?")
    assert data["reports"][0]["spec"] == {"title": "Launch", "blocks": [{"kind": "stat"}]}  # JSON, not text
    assert data["records"][0]["body"] == {"party": "Label Co", "portal": {}}
    assert data["twin_dials"][0]["body"] == {"value": 4, "source": "you"}
    assert data["twin_examples"][0]["body"]["text"] == "Cheers, Sam"
    assert data["twin_channels"][0]["body"] == {"kind": "gmail"}
    assert data["cards"][0]["args"] == {"kind": "mcp_stdio"}
    app = data["apps"][0]
    assert "token_sealed" not in app and "argv" not in app
    assert app["address"] == "http://127.0.0.1:9/mcp?mode=fast"
    assert data["agent_leases"][0]["label"] == "Claude"
    assert "seal_items" not in data and "memory_trash" not in data and "settings" not in data

    said = {item["what"] for item in manifest["left_out"]}
    for named in (
        "apps.token_sealed",
        "apps.argv",
        "the setting vault_key",
        "the table seal_items",
        "the table memory_trash",
        "values named cards.argv",
        "values named cards.token",
        "values named twin_channels.refresh_token",
        "values named records.password",
        "the model key, and any key kept in this computer's seal",
        "connected accounts (Gmail, Notion) and their tokens",
        "the windows' session token",
    ):
        assert named in said, named
    assert all(item["why"] for item in manifest["left_out"])


def test_the_route_answers_the_same_bundle_as_a_file(home: tuple[Daemon, str, dict[str, str]]) -> None:
    daemon, _, live = home
    client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
    r = client.get("/export")
    assert r.status_code == 200
    assert r.headers["content-disposition"].startswith('attachment; filename="athena-export-')
    _never(r.json(), live)
    assert r.json()["data"]["spaces"][0]["name"] == "Launch"
    assert TestClient(create_app(daemon, token="t")).get("/export").status_code == 401


def test_an_empty_daemon_exports_its_defaults(client: TestClient) -> None:
    made = client.get("/export").json()
    assert made["settings"]["look"] == DEFAULT_LOOK and made["settings"]["person"] == {"name": ""}
    assert "engine" not in made["settings"] and made["settings"]["memory"] == {}
    assert made["data"]["spaces"] == [] and made["data"]["memory"] == []


def test_the_cli_writes_a_new_file_and_never_overwrites(
    home: tuple[Daemon, str, dict[str, str]], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    daemon, _, live = home
    assert daemon.data_dir is not None
    out = tmp_path / "out" / "bundle.json"
    out.parent.mkdir()
    assert export.main([str(daemon.data_dir), str(out)]) == 0  # beside a daemon that holds the database
    made = json.loads(out.read_text(encoding="utf-8"))
    _never(made, live)
    assert made["data"]["spaces"][0]["name"] == "Launch"
    assert "exported" in capsys.readouterr().out
    before = out.read_bytes()
    assert export.main([str(daemon.data_dir), str(out)]) == 2
    assert out.read_bytes() == before
    assert export.main([str(tmp_path / "out"), str(tmp_path / "other.json")]) == 2  # no database there
    assert export.main([]) == 2
    assert "usage" in capsys.readouterr().err


def test_the_bundle_carries_the_receipts_of_what_was_done(home: tuple[Daemon, str, dict[str, str]]) -> None:
    """The audit is the person's too (ADR 0041): its receipts travel, with their keys and outcomes."""
    daemon, space, _ = home
    daemon.receipts.write(
        space_id=space,
        actor="twin",
        action="gmail.send_mail",
        target="sam@example.com",
        summary="Gmail: send mail (Launch)",
        outcome="ok",
        key="tw0123",
    )
    assert daemon.data_dir is not None
    made = export.from_folder(daemon.data_dir)
    carried = [r for r in made["data"]["receipts"] if r["action"] == "gmail.send_mail"]
    assert [(r["space_id"], r["target"], r["idem_key"], r["outcome"]) for r in carried] == [
        (space, "sam@example.com", "tw0123", "ok")
    ]
    assert all(left["what"] != "receipts" for left in made["manifest"]["left_out"])

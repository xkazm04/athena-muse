"""A project's own engine and model (ADR 0032 as amended): it overrides the Settings choice on every
surface of that project, and one that cannot run stops that project's turns with the reason. Every
model call here goes to a mock transport."""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena import engine as engine_mod
from athena import routes_turn
from athena.app import Daemon
from athena.engine import EngineError
from athena.routines.host import Host
from athena.spaces import Spaces
from athena.store import Store
from report_kit import project, use_sql_records

CLAUDE_KEY = "sk-ant-test-0456"


@pytest.fixture(autouse=True)
def _clean(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.delenv("META_API_KEY", raising=False)
    routes_turn.TRANSPORT = None
    yield
    routes_turn.TRANSPORT = None


def new_space(client: TestClient, name: str) -> str:
    resp = client.post("/spaces", json={"name": name})
    assert resp.status_code in (200, 201), resp.text
    return str(resp.json()["id"])


def lines(resp: httpx.Response) -> list[dict[str, Any]]:
    return [json.loads(x) for x in resp.text.splitlines()]


def chat_sse(text: str) -> httpx.Response:
    chunks = [{"choices": [{"delta": {"content": text}}]}, {"choices": [], "usage": {"prompt_tokens": 5}}]
    body = "".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n"
    return httpx.Response(200, content=body.encode(), headers={"content-type": "text/event-stream"})


def claude_sse(text: str) -> httpx.Response:
    events = [
        {"type": "message_start", "message": {"usage": {"input_tokens": 9, "output_tokens": 1}}},
        {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}},
        {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": text}},
        {"type": "content_block_stop", "index": 0},
        {"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {"output_tokens": 3}},
        {"type": "message_stop"},
    ]
    body = "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events)
    return httpx.Response(200, content=body.encode(), headers={"content-type": "text/event-stream"})


# --- the row and the route ------------------------------------------------------------------------


def test_a_project_from_before_the_columns_follows_settings(tmp_path: Path) -> None:
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript(
        "CREATE TABLE spaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, brief TEXT NOT NULL, "
        "apps TEXT NOT NULL, hue INTEGER NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL);"
        "INSERT INTO spaces VALUES ('spc_old', 'Old', '', '[]', 3, '2026-10-01T00:00:00Z', "
        "'2026-10-01T00:00:00Z');"
    )
    old.close()
    store = Store(path)  # the migration adds the two columns, empty
    have = {r["name"] for r in store.query("PRAGMA table_info(spaces)")}
    assert {"engine", "model"} <= have
    spaces = Spaces(store, busy=None)  # type: ignore[arg-type]  # reads only
    summary = spaces.get("spc_old")
    assert "engine" not in summary and "model" not in summary
    assert spaces.engine_of("spc_old") is None
    store.migrate()  # and again changes nothing
    assert spaces.engine_of("spc_old") is None


def test_the_route_sets_and_clears_a_projects_engine(client: TestClient, daemon: Daemon) -> None:
    space_id = new_space(client, "Garden")
    resp = client.post(f"/spaces/{space_id}/engine", json={"engine": "local", "model": " qwen3 "})
    assert resp.status_code == 200
    assert resp.json()["engine"] == "local" and resp.json()["model"] == "qwen3"
    got = client.get(f"/spaces/{space_id}").json()
    assert got["engine"] == "local" and got["model"] == "qwen3"
    assert daemon.spaces.engine_of(space_id) == ("local", "qwen3")
    # The engine's default model when none is named.
    assert "model" not in client.post(f"/spaces/{space_id}/engine", json={"engine": "local"}).json()
    cleared = client.delete(f"/spaces/{space_id}/engine")
    assert cleared.status_code == 200 and "engine" not in cleared.json() and "model" not in cleared.json()
    assert daemon.spaces.engine_of(space_id) is None
    # Settings is untouched by either.
    assert "choice" not in client.get("/settings").json()


@pytest.mark.parametrize(
    ("body", "status", "says"),
    [
        ({"engine": "gpt"}, 400, "engine must be one of"),
        ({}, 400, "engine must be one of"),
        ({"engine": "local", "model": "two words"}, 400, "a model is a name without spaces"),
        ({"engine": "local", "model": 7}, 400, "send the model as text"),
        ({"engine": "scripted", "model": "x"}, 400, "the simulated engine takes no model"),
        ({"engine": "muse"}, 503, "There is no Meta key"),
        ({"engine": "claude_api"}, 503, "There is no Anthropic key"),
    ],
)
def test_the_route_refuses_in_plain_words(
    client: TestClient, body: dict[str, Any], status: int, says: str
) -> None:
    space_id = new_space(client, "Refusals")
    resp = client.post(f"/spaces/{space_id}/engine", json=body)
    assert resp.status_code == status and says in resp.json()["reason"]
    assert "engine" not in client.get(f"/spaces/{space_id}").json()


def test_an_unknown_project_is_a_404(client: TestClient) -> None:
    assert client.post("/spaces/spc_nope/engine", json={"engine": "local"}).status_code == 404
    assert client.delete("/spaces/spc_nope/engine").status_code == 404


# --- the turns ------------------------------------------------------------------------------------


def test_two_projects_turns_run_on_their_own_engines(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    sent: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        sent.append(req)
        if req.url.host == "api.anthropic.com":
            return claude_sse("Claude here")
        return chat_sse("Local here")

    routes_turn.TRANSPORT = httpx.MockTransport(handler)
    monkeypatch.setenv("ATHENA_MODEL", "pinned-model")  # a project's own model wins over the pin
    garden, music = new_space(client, "Garden"), new_space(client, "Music")
    client.post("/engine/key", json={"key": CLAUDE_KEY, "provider": "anthropic"})
    assert (
        client.post(f"/spaces/{garden}/engine", json={"engine": "local", "model": "qwen3"}).status_code == 200
    )
    assert client.post(f"/spaces/{music}/engine", json={"engine": "claude_api"}).status_code == 200

    on_garden = lines(client.post("/run", json={"text": "hi", "space_id": garden}))
    assert on_garden[0]["engine"] == "local" and any(e.get("delta") == "Local here" for e in on_garden)
    assert sent[-1].url.host == "127.0.0.1" and json.loads(sent[-1].content)["model"] == "qwen3"

    on_music = lines(client.post("/run", json={"text": "hi", "space_id": music}))
    assert on_music[0]["engine"] == "claude_api" and any(e.get("delta") == "Claude here" for e in on_music)
    # No model of its own: the environment's pin, as for any engine.
    assert (
        sent[-1].url.host == "api.anthropic.com" and json.loads(sent[-1].content)["model"] == "pinned-model"
    )

    # The core and a project with no engine of its own follow Settings (here: nothing, so simulated).
    before = len(sent)
    on_core = lines(client.post("/run", json={"text": "hi", "space_id": ""}))
    assert on_core[0]["engine"] == "scripted" and on_core[0]["simulated"] is True
    assert len(sent) == before

    rows = {r["space_id"]: r for r in daemon.ledger.page(20)["rows"] if r["surface"] == "turn"}
    assert rows[garden]["engine"] == "local" and rows[garden]["model"] == "qwen3"
    assert rows[music]["engine"] == "claude_api" and rows[music]["cost_estimated"] is True


def test_a_projects_engine_beats_the_settings_choice_and_the_pin(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    routes_turn.TRANSPORT = httpx.MockTransport(lambda _r: chat_sse("Local here"))
    monkeypatch.setenv("ATHENA_ENGINE", "scripted")
    garden = new_space(client, "Garden")
    client.post(f"/spaces/{garden}/engine", json={"engine": "local"})
    assert lines(client.post("/run", json={"text": "hi", "space_id": garden}))[0]["engine"] == "local"


def test_a_projects_engine_that_cannot_run_stops_its_turns_and_no_other_takes_them(
    client: TestClient, daemon: Daemon
) -> None:
    sent: list[httpx.Request] = []
    routes_turn.TRANSPORT = httpx.MockTransport(lambda r: sent.append(r) or claude_sse("never"))
    music = new_space(client, "Music")
    client.post("/engine/key", json={"key": CLAUDE_KEY, "provider": "anthropic"})
    client.post(f"/spaces/{music}/engine", json={"engine": "claude_api"})
    client.delete("/engine/key?provider=anthropic")  # the key goes; the project's choice stays
    run = client.post("/run", json={"text": "hi", "space_id": music})
    assert run.status_code == 503
    reason = run.json()["reason"]
    assert reason.startswith(
        "Claude API is chosen for this project but cannot run here: there is no Anthropic key"
    )
    assert "or choose another engine for this project; Athena does not switch engines on her own" in reason
    assert sent == []
    # The rest of Athena is not stopped by one project's choice.
    assert client.post("/run", json={"text": "hi", "space_id": ""}).status_code == 200
    assert client.get(f"/spaces/{music}").json()["engine"] == "claude_api"


def test_local_only_refuses_a_projects_cloud_engine(client: TestClient) -> None:
    music = new_space(client, "Music")
    client.post("/engine/key", json={"key": CLAUDE_KEY, "provider": "anthropic"})
    client.post(f"/spaces/{music}/engine", json={"engine": "claude_api"})
    client.post("/settings/local-only", json={"local_only": True})
    run = client.post("/run", json={"text": "hi", "space_id": music})
    assert run.status_code == 503 and run.json()["reason"].startswith("Local-only is on, and Claude API")
    refused = client.post(f"/spaces/{music}/engine", json={"engine": "claude_api"})
    assert refused.status_code == 503 and "Local-only is on" in refused.json()["reason"]


# --- every surface asks for the project's engine --------------------------------------------------


def test_every_project_surface_builds_for_its_project(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    asked: list[str] = []

    def spy(_daemon: Daemon, _keys: Any, *, space_id: str = "", transport: Any = None) -> Any:
        asked.append(space_id)
        raise EngineError("spy")

    monkeypatch.setattr(engine_mod, "for_daemon", spy)
    # The report's compose.
    reported = project(use_sql_records(daemon))
    assert client.post(f"/spaces/{reported}/report/compose").json()["reason"] == "spy"
    assert asked[-1] == reported
    # A twin's setup turn.
    twin_space = new_space(client, "Twin home")
    twin = client.post("/twins", json={"space_id": twin_space}).json()["id"]
    assert client.post(f"/twins/{twin}/say", json={"text": ""}).json()["reason"] == "spy"
    assert asked[-1] == twin_space
    # A draft's stage turn: the draft makes its own project.
    draft = client.post("/drafts", json={"need": "track my invoices"}).json()
    assert client.post(f"/drafts/{draft['id']}/say", json={"text": ""}).json()["reason"] == "spy"
    assert asked[-1] == draft["space_id"] and draft["space_id"]
    # The person's turn.
    assert client.post("/run", json={"text": "hi", "space_id": twin_space}).json()["reason"] == "spy"
    assert asked[-1] == twin_space


def test_a_routine_runs_on_its_projects_engine(daemon: Daemon) -> None:
    built: list[str] = []
    fallback = object()

    def engine_for(space_id: str) -> Any:
        built.append(space_id)
        return object()

    host = Host(daemon, lambda: fallback, engine_for=engine_for)  # type: ignore[arg-type, return-value]
    routine: Any = {"space_id": "spc_garden"}
    assert host._engine_of(routine)() is not fallback and built == ["spc_garden"]
    assert Host(daemon, lambda: fallback)._engine_of(routine)() is fallback  # type: ignore[arg-type, return-value]

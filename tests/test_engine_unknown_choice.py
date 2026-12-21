"""An engine id this version does not know, stored in Settings or for a project, stops the turn with
the reason and is kept (ADR 0059). It is never read as "nothing chosen", so neither the default, the
`ATHENA_ENGINE` pin nor the Settings choice takes the turn. Every model call goes to a mock transport."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena import routes_turn
from athena.app import Daemon
from athena.engine import EngineError, blocked, build_engine, decide, status
from athena.keys import KeyStore
from athena.settings import ENGINE_KEY


@pytest.fixture(autouse=True)
def _clean(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.delenv("META_API_KEY", raising=False)
    routes_turn.TRANSPORT = None
    yield
    routes_turn.TRANSPORT = None


def chat_sse(text: str) -> httpx.Response:
    chunks = [{"choices": [{"delta": {"content": text}}]}, {"choices": [], "usage": {"prompt_tokens": 5}}]
    body = "".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n"
    return httpx.Response(200, content=body.encode(), headers={"content-type": "text/event-stream"})


def recording(sent: list[httpx.Request]) -> httpx.MockTransport:
    def handler(req: httpx.Request) -> httpx.Response:
        sent.append(req)
        return chat_sse("Muse here")

    return httpx.MockTransport(handler)


def with_meta_key() -> KeyStore:
    keys = KeyStore(None)
    keys.save("sk-test-meta")
    return keys


# --- the choice function --------------------------------------------------------------------------


@pytest.mark.parametrize("stored", ["gemini", "Muse-2", "claude_api_v2"])
def test_an_unknown_stored_choice_is_not_nothing_chosen(stored: str, monkeypatch: pytest.MonkeyPatch) -> None:
    keys = with_meta_key()  # with nothing chosen, this key would make Muse the default
    monkeypatch.setenv("ATHENA_ENGINE", "muse")  # nor does the pin take it
    with pytest.raises(EngineError) as e:
        decide(keys, stored)
    assert f'"{stored}"' in e.value.reason and "does not know" in e.value.reason
    assert "Athena does not switch engines on her own" in e.value.reason
    with pytest.raises(EngineError):
        build_engine(keys, stored=stored)
    # Shown, not raised, where the person fixes it (ADR 0032, decision 4).
    assert blocked(keys, stored) == e.value.reason
    shown = status(keys, stored)
    assert shown["blocked"] == e.value.reason and shown["simulated"] is False


def test_a_long_stored_value_is_shortened_in_the_reason() -> None:
    with pytest.raises(EngineError) as e:
        decide(KeyStore(None), "x" * 500)
    assert len(e.value.reason) < 300


# --- Settings ---------------------------------------------------------------------------------------


def test_an_unknown_settings_engine_stops_the_turn_and_is_kept(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    sent: list[httpx.Request] = []
    routes_turn.TRANSPORT = recording(sent)
    assert client.post("/engine/key", json={"key": "sk-test-meta"}).status_code == 200
    daemon.settings.set(ENGINE_KEY, "gemini")  # a newer Athena's choice, read by this one
    monkeypatch.setenv("ATHENA_ENGINE", "muse")

    run = client.post("/run", json={"text": "hello", "space_id": ""})
    assert run.status_code == 503 and run.json()["error"] == "engine_unavailable"
    reason = run.json()["reason"]
    assert '"gemini"' in reason and "in Settings" in reason
    assert sent == []  # no provider was called in its place

    view = client.get("/settings").json()  # Settings still answers, and shows why
    assert view["blocked"] == reason and view["source"] == "setting" and "choice" not in view
    assert client.get("/engine").json()["blocked"] == reason
    assert client.post("/engine/probe").json() == {"ok": False, "error": reason}
    assert daemon.settings.engine_choice() == "gemini"  # kept, never rewritten

    # Choosing a known engine in Settings is how the person moves on.
    assert client.post("/settings/engine", json={"engine": "muse"}).status_code == 200
    ran = client.post("/run", json={"text": "hello", "space_id": ""})
    assert ran.status_code == 200 and len(sent) == 1


# --- a project ------------------------------------------------------------------------------------


def lines(resp: httpx.Response) -> list[dict[str, Any]]:
    return [json.loads(x) for x in resp.text.splitlines()]


def test_an_unknown_project_engine_stops_that_project_and_no_other_engine_takes_it(
    client: TestClient, daemon: Daemon
) -> None:
    sent: list[httpx.Request] = []
    routes_turn.TRANSPORT = recording(sent)
    assert client.post("/engine/key", json={"key": "sk-test-meta"}).status_code == 200
    assert client.post("/settings/engine", json={"engine": "muse"}).status_code == 200
    space_id = str(client.post("/spaces", json={"name": "Garden"}).json()["id"])
    daemon.store.run("UPDATE spaces SET engine = ?, model = ? WHERE id = ?", ("gemini", "g-2", space_id))

    run = client.post("/run", json={"text": "hi", "space_id": space_id})
    assert run.status_code == 503
    reason = run.json()["reason"]
    assert '"gemini"' in reason and "for this project" in reason
    assert sent == []  # the Settings choice (Muse, with its key) did not take the project's turn

    # The rest of Athena keeps running on Settings.
    core = lines(client.post("/run", json={"text": "hi", "space_id": ""}))
    assert core[0]["engine"] == "muse" and len(sent) == 1
    assert daemon.spaces.engine_of(space_id) == ("gemini", "g-2")  # kept

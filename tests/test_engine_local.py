"""A model on this computer (ADR 0034): an OpenAI-shaped endpoint held to loopback, and local-only,
which refuses every engine whose words leave this computer on every surface."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena import routes_turn
from athena.app import Daemon
from athena.engine import DEFAULT_LOCAL_URL, EngineError, TextDelta, ToolCall, Usage, build_engine, options
from athena.engine.meta import LocalEngine
from athena.keys import KeyStore
from athena.server import create_app
from report_kit import project, use_sql_records

H = {"Authorization": "Bearer t"}


@pytest.fixture(autouse=True)
def _clean(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for name in ("META_API_KEY", "ATHENA_LOCAL_URL", "ATHENA_LOCAL_MODEL"):
        monkeypatch.delenv(name, raising=False)
    routes_turn.TRANSPORT = None
    yield
    routes_turn.TRANSPORT = None


def sse(*chunks: Any) -> httpx.Response:
    body = "".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n"
    return httpx.Response(200, content=body.encode(), headers={"content-type": "text/event-stream"})


def local(handler: Any, model: str = "llama3.2") -> LocalEngine:
    return LocalEngine(None, model=model, base_url=DEFAULT_LOCAL_URL, transport=httpx.MockTransport(handler))


# --- the engine -----------------------------------------------------------------------------------


def test_the_local_engine_speaks_chat_completions_with_no_key() -> None:
    seen: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        return sse(
            {"choices": [{"delta": {"content": "Hel"}}]},
            {"choices": [{"delta": {"content": "lo"}}]},
            {
                "choices": [
                    {
                        "delta": {
                            "tool_calls": [
                                {"index": 0, "id": "c1", "function": {"name": "recall", "arguments": "{}"}}
                            ]
                        }
                    }
                ]
            },
            {"choices": [], "usage": {"prompt_tokens": 7, "completion_tokens": 2}},
        )

    engine = local(handler)
    out = list(engine.complete([{"role": "user", "content": "hi"}], [{"type": "function"}]))
    assert [c.text for c in out if isinstance(c, TextDelta)] == ["Hel", "lo"]
    assert ToolCall("c1", "recall", {}) in out and out[-1] == Usage(7, 2)
    req = seen[0]
    assert str(req.url) == "http://127.0.0.1:11434/v1/chat/completions"
    assert "authorization" not in req.headers  # nothing to send, so nothing is sent
    assert json.loads(req.content)["model"] == "llama3.2"
    assert (engine.id, engine.simulated, engine.cost_estimated) == ("local", False, False)  # unpriced


@pytest.mark.parametrize(
    ("status", "said"),
    [
        (404, "The local model llama3.2 is not there; pull it first (ollama pull llama3.2)"),
        (500, "The local model answered with an error (500)"),
        (429, "The local model is rate limiting"),
    ],
)
def test_its_errors_say_local_model_not_meta(status: int, said: str) -> None:
    with pytest.raises(EngineError) as e:
        list(local(lambda _: httpx.Response(status, text="no")).complete([], []))
    assert e.value.reason.startswith(said) and "Meta" not in e.value.reason


def test_an_unreachable_local_server_is_said_plainly() -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused")

    with pytest.raises(EngineError, match="is Ollama"):
        list(local(handler).complete([], []))
    assert local(handler).probe() == {
        "ok": False,
        "error": f"Could not reach the local model at {DEFAULT_LOCAL_URL}; is Ollama (or another local "
        "server) running?",
    }


def test_build_takes_the_local_model_and_address_from_the_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ATHENA_ENGINE", "local")
    engine = build_engine(KeyStore(None))
    assert isinstance(engine, LocalEngine) and engine.model == "llama3.2"
    monkeypatch.setenv("ATHENA_LOCAL_MODEL", "qwen3:8b")
    monkeypatch.setenv("ATHENA_LOCAL_URL", "http://localhost:8080/v1")
    assert build_engine(KeyStore(None)).model == "qwen3:8b"
    assert build_engine(KeyStore(None), stored="local").id == "local"


@pytest.mark.parametrize("url", ["https://ollama.example.test/v1", "http://192.168.1.20:11434/v1"])
def test_a_local_address_off_this_computer_is_refused(monkeypatch: pytest.MonkeyPatch, url: str) -> None:
    monkeypatch.setenv("ATHENA_LOCAL_URL", url)
    host = httpx.URL(url).host
    with pytest.raises(EngineError) as e:
        build_engine(KeyStore(None), stored="local")
    assert e.value.reason.startswith(f"ATHENA_LOCAL_URL points at {host}, which is not this computer")
    offered = {o["id"]: o for o in options(KeyStore(None))}
    assert offered["local"]["readiness"] == "refused" and host in offered["local"]["reason"]


# --- through the daemon ---------------------------------------------------------------------------


def test_a_turn_runs_on_the_local_model_and_is_unpriced(client: TestClient, daemon: Daemon) -> None:
    sent: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        sent.append(req)
        return sse(
            {"choices": [{"delta": {"content": "Hi from here"}}]},
            {"choices": [], "usage": {"prompt_tokens": 10, "completion_tokens": 3}},
        )

    routes_turn.TRANSPORT = httpx.MockTransport(handler)
    view = client.post("/settings/engine", json={"engine": "local"}).json()
    assert view["engine"] == "local" and "blocked" not in view
    lines = [
        json.loads(x) for x in client.post("/run", json={"text": "hi", "space_id": ""}).text.splitlines()
    ]
    assert lines[0]["type"] == "start" and lines[0]["engine"] == "local" and lines[0]["simulated"] is False
    assert any(e.get("delta") == "Hi from here" for e in lines)
    assert sent and all(r.url.host == "127.0.0.1" for r in sent)
    row = daemon.ledger.page(10)["rows"][0]
    assert row["engine"] == "local" and row["model"] == "llama3.2" and "cost_usd" not in row


def test_local_only_refuses_every_cloud_engine_and_says_so(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("athena.engine.cli.which", lambda name: f"/bin/{name}")
    client.post("/engine/key", json={"key": "sk-test"})
    view = client.post("/settings/local-only", json={"local_only": True}).json()
    assert view["local_only"] is True
    offered = {o["id"]: o for o in view["engines"]}
    for cloud in ("muse", "muse_code", "claude_code"):
        assert offered[cloud]["readiness"] == "refused"
        assert offered[cloud]["reason"].startswith("Local-only is on")
    assert offered["local"]["readiness"] == "ready" and offered["scripted"]["readiness"] == "simulated"
    refused = client.post("/settings/engine", json={"engine": "claude_code"})
    assert refused.status_code == 503 and "Local-only is on" in refused.json()["reason"]
    assert client.post("/settings/engine", json={"engine": "local"}).json()["engine"] == "local"


def test_local_only_stops_a_chosen_cloud_engine_on_every_surface(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    sent: list[httpx.Request] = []
    routes_turn.TRANSPORT = httpx.MockTransport(lambda r: sent.append(r) or sse())
    client.post("/engine/key", json={"key": "sk-test"})
    assert client.post("/settings/engine", json={"engine": "muse"}).json()["engine"] == "muse"
    client.post("/settings/local-only", json={"local_only": True})
    view = client.get("/settings").json()  # the choice stays; Settings shows why it cannot run
    assert view["engine"] == "muse" and view["choice"] == "muse"
    reason = view["blocked"]
    assert reason.startswith("Local-only is on, and Muse sends your words off this computer (to Meta)")
    assert "does not switch engines on her own" in reason
    assert client.get("/engine").json()["blocked"] == reason
    run = client.post("/run", json={"text": "hello", "space_id": ""})
    assert run.status_code == 503 and run.json() == {"error": "engine_unavailable", "reason": reason}
    assert client.post("/engine/probe").json() == {"ok": False, "error": reason}
    space_id = project(use_sql_records(daemon))  # another surface: the report's compose
    report = client.post(f"/spaces/{space_id}/report/compose")
    assert report.status_code == 503 and report.json()["reason"] == reason
    assert sent == []  # not one call left this computer
    # Off again, the same choice runs.
    client.post("/settings/local-only", json={"local_only": False})
    assert client.post("/run", json={"text": "hello", "space_id": ""}).status_code == 200
    assert sent


def test_local_only_also_holds_a_pinned_engine(monkeypatch: pytest.MonkeyPatch) -> None:
    keys = KeyStore(None)
    keys.save("sk-test")
    monkeypatch.setenv("ATHENA_ENGINE", "muse")
    with pytest.raises(EngineError, match="Local-only is on"):
        build_engine(keys, local_only=True)
    monkeypatch.delenv("ATHENA_ENGINE")
    # Nothing chosen and a key stored: Muse is the default, and local-only stops it rather than
    # handing the turn to the local model (ADR 0032).
    with pytest.raises(EngineError, match="Local-only is on, and Muse"):
        build_engine(keys, local_only=True)
    assert build_engine(KeyStore(None), local_only=True).id == "scripted"


def test_local_only_announces_the_engine_and_refuses_a_bad_body(client: TestClient, daemon: Daemon) -> None:
    seen: list[dict[str, Any]] = []
    original = daemon.events.publish

    def keep(event: dict[str, Any]) -> None:
        seen.append(event)
        original(event)

    daemon.events.publish = keep  # type: ignore[method-assign]
    client.post("/settings/local-only", json={"local_only": True})
    assert seen and seen[-1]["type"] == "engine"
    for body in ({"local_only": "yes"}, {}, {"local_only": 1}):
        r = client.post("/settings/local-only", json=body)
        assert r.status_code == 400 and "local_only as true or false" in r.json()["reason"]
    assert daemon.settings.local_only() is True


def test_local_only_survives_a_reopen(tmp_path: Path) -> None:
    first = Daemon.open(tmp_path)
    try:
        c = TestClient(create_app(first, token="t"), headers=H)
        assert c.get("/settings").json()["local_only"] is False
        c.post("/settings/local-only", json={"local_only": True})
    finally:
        first.store.close()
    again = Daemon.open(tmp_path)
    try:
        assert again.settings.local_only() is True
    finally:
        again.store.close()

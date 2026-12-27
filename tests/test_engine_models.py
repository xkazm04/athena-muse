"""The models each engine offers (ADR 0095): asked of Anthropic, OpenAI and the local server through a mock
transport, of Codex through a fake program, else Athena's own list; every list says where it came from,
and one that could not be fetched says why. No test reaches the network."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena import routes_turn
from athena.app import Daemon
from athena.connectors.seal import MemorySeal
from athena.contracts import EngineModels
from athena.engine import NOT_HERE, PLANNED, EngineError, build_engine
from athena.engine.candidate import try_engine
from athena.engine.cli import CliCall, CliResult
from athena.engine.models import chat_model, codex_models, declared, listing
from athena.keys import KeyStore

KEY = "sk-synthetic-not-a-real-key-0000"


@pytest.fixture(autouse=True)
def _no_transport() -> Iterator[None]:
    yield
    routes_turn.TRANSPORT = None


def keyed(provider: str = "anthropic") -> KeyStore:
    keys = KeyStore(None, seal=MemorySeal())
    keys.save(KEY, provider)  # type: ignore[arg-type]
    return keys


def mock(
    handler: Callable[[httpx.Request], httpx.Response],
) -> tuple[httpx.MockTransport, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    return httpx.MockTransport(record), seen


def ids(listed: EngineModels) -> list[str]:
    return [m["id"] for m in listed["models"]]


# --- Anthropic ----------------------------------------------------------------------------------------


def anthropic_page(request: httpx.Request) -> httpx.Response:
    if request.url.params.get("after_id") == "claude-haiku-5-5":
        rows = [{"id": "claude-opus-4-1", "display_name": "Claude Opus 4.1", "lifecycle": "retired"}]
        return httpx.Response(200, json={"data": rows, "has_more": False, "last_id": "claude-opus-4-1"})
    rows = [
        {"id": "claude-opus-5-6", "display_name": "Claude Opus 5.6", "lifecycle": "active"},
        {"id": "claude-sonnet-5-5", "display_name": "Claude Sonnet 5.5", "lifecycle": "active"},
        {"id": "claude-new-9", "display_name": "Claude New 9", "lifecycle": "active"},
        {"id": "claude-haiku-5-5", "display_name": "Claude Haiku 5.5", "lifecycle": "deprecated"},
    ]
    return httpx.Response(200, json={"data": rows, "has_more": True, "last_id": "claude-haiku-5-5"})


def test_the_claude_api_lists_anthropic_s_models_on_the_key_page_by_page() -> None:
    transport, seen = mock(anthropic_page)
    listed = listing("claude_api", keyed(), transport=transport)
    assert listed["source"] == "provider" and "reason" not in listed
    # the default first, a retired model left out
    assert ids(listed) == ["claude-sonnet-5-5", "claude-opus-5-6", "claude-new-9", "claude-haiku-5-5"]
    by_id = {m["id"]: m for m in listed["models"]}
    assert by_id["claude-sonnet-5-5"] == {
        "id": "claude-sonnet-5-5",
        "label": "Claude Sonnet 5.5",
        "default": True,
        "note": "est. $2.00 in and $10.00 out per million tokens",
    }
    assert "note" not in by_id["claude-new-9"]  # not in the price table: no price is guessed
    assert by_id["claude-haiku-5-5"]["note"].startswith("deprecated: Anthropic is retiring it; est.")
    assert [str(r.url) for r in seen] == [
        "https://api.anthropic.com/v1/models?limit=100",
        "https://api.anthropic.com/v1/models?limit=100&after_id=claude-haiku-5-5",
    ]
    assert all(r.method == "GET" and r.headers["x-api-key"] == KEY for r in seen)
    assert seen[0].headers["anthropic-version"]


def test_pages_stop_at_the_bound() -> None:
    def endless(request: httpx.Request) -> httpx.Response:
        n = len(request.url.params.get("after_id", ""))
        row = {"id": f"claude-x-{n}", "display_name": "X", "lifecycle": "active"}
        return httpx.Response(200, json={"data": [row], "has_more": True, "last_id": "a" * (n + 1)})

    transport, seen = mock(endless)
    listing("claude_api", keyed(), transport=transport)
    assert len(seen) == 5


# --- OpenAI ------------------------------------------------------------------------------------------


def openai_list(_: httpx.Request) -> httpx.Response:
    rows = [
        {"id": "gpt-6.2-sol", "created": 300, "object": "model", "owned_by": "openai"},
        {"id": "gpt-6.3-astra", "created": 400, "object": "model", "owned_by": "openai"},
        {"id": "gpt-6-luna", "created": 100, "object": "model", "owned_by": "openai"},
        {"id": "o9-mini", "created": 50, "object": "model", "owned_by": "openai"},
        {"id": "gpt-6-realtime", "created": 500, "object": "model", "owned_by": "openai"},
        {"id": "gpt-6-image", "created": 500, "object": "model", "owned_by": "openai"},
        {"id": "text-embedding-4", "created": 500, "object": "model", "owned_by": "openai"},
        {"id": "whisper-2", "created": 500, "object": "model", "owned_by": "openai"},
        {"id": "gpt-6.2-astra-pro", "created": 500, "object": "model", "owned_by": "openai"},
    ]
    return httpx.Response(200, json={"object": "list", "data": rows})


def test_openai_s_api_lists_the_chat_models_on_the_key_newest_first() -> None:
    transport, seen = mock(openai_list)
    listed = listing("openai_api", keyed("openai"), transport=transport)
    assert listed["source"] == "provider"
    assert ids(listed) == ["gpt-6.2-sol", "gpt-6.3-astra", "gpt-6-luna", "o9-mini"]
    assert listed["models"][0].get("default") is True
    assert "note" not in listed["models"][3]  # unpriced, and not guessed
    assert str(seen[0].url) == "https://api.openai.com/v1/models"
    assert seen[0].headers["authorization"] == f"Bearer {KEY}"


@pytest.mark.parametrize(
    ("model", "chat"),
    [
        ("gpt-6.2-sol", True),
        ("o9", True),
        ("gpt-6-mini-tts", False),
        ("gpt-6-audio-preview", False),
        ("gpt-6-transcribe", False),
        ("gpt-6-search-preview", False),
        ("omni-moderation-latest", False),
        ("dall-e-4", False),
        ("ft:gpt-6-sol:org::abc", False),
    ],
)
def test_chat_models_are_read_by_name(model: str, chat: bool) -> None:
    assert chat_model(model) is chat


# --- the local server --------------------------------------------------------------------------------


def test_the_local_model_lists_ollama_s_tags_on_this_computer(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HTTPS_PROXY", "http://proxy.example:3128")  # never used for this computer

    def tags(request: httpx.Request) -> httpx.Response:
        rows = [
            {"name": "qwen3:8b", "size": 5_200_000_000, "details": {"parameter_size": "8.2B"}},
            {"name": "llama3.2:latest", "size": 2_000_000_000, "details": {"parameter_size": "3.2B"}},
        ]
        return httpx.Response(200, json={"models": rows})

    transport, seen = mock(tags)
    listed = listing("local", KeyStore(None, seal=MemorySeal()), local_only=True, transport=transport)
    assert listed["source"] == "provider"
    assert listed["models"] == [
        {
            "id": "llama3.2:latest",
            "label": "llama3.2:latest",
            "default": True,
            "note": "3.2B, 2.0 GB, on this computer",
        },
        {"id": "qwen3:8b", "label": "qwen3:8b", "note": "8.2B, 5.2 GB, on this computer"},
    ]
    assert str(seen[0].url) == "http://127.0.0.1:11434/api/tags"


def test_a_model_ollama_only_hands_on_is_no_local_model(daemon: Daemon) -> None:
    """Ollama lists models that run on its own servers among those on this computer, told by their name or by
    whose server answers for them (`remote_host`, `remote_model` in its `api/types.go`; not seen in a real
    answer)."""

    def tags(_: httpx.Request) -> httpx.Response:
        rows = [
            {"name": "gpt-oss:120b-cloud", "size": 384},
            {"name": "qwen3-coder:cloud"},
            {"name": "mine", "remote_model": "big", "remote_host": "https://ollama.com:443"},
            {"name": "cloudy:8b", "size": 5_000_000_000},
        ]
        return httpx.Response(200, json={"models": rows})

    listed = listing("local", KeyStore(None, seal=MemorySeal()), local_only=True, transport=mock(tags)[0])
    assert ids(listed) == ["cloudy:8b"]

    # nor is one tried or run because somebody names it: the paper would say that it stays here
    never, asked = mock(lambda _: httpx.Response(500))
    tried = try_engine(
        "local", KeyStore(None, seal=MemorySeal()), daemon.spend, model="gpt-oss:120b-cloud", transport=never
    )
    assert tried["ok"] is False and tried["error"] == NOT_HERE and tried["sent"]["left"] is False
    with pytest.raises(EngineError, match="not on this computer"):
        build_engine(KeyStore(None, seal=MemorySeal()), stored="local", model="qwen3-coder:cloud")
    assert asked == []


def test_a_local_server_with_no_model_says_to_pull_one() -> None:
    transport, _ = mock(lambda _: httpx.Response(200, json={"models": []}))
    listed = listing("local", KeyStore(None, seal=MemorySeal()), transport=transport)
    assert listed == {
        "engine": "local",
        "models": [],
        "source": "provider",
        "reason": "The local model server has no models yet: pull one (ollama pull llama3.2)",
    }


def test_a_local_server_that_is_not_running_gives_athena_s_own_list_and_why() -> None:
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    listed = listing("local", KeyStore(None, seal=MemorySeal()), transport=mock(down)[0])
    assert listed["source"] == "declared" and ids(listed) == ["llama3.2"]
    assert listed["reason"] == (
        "Could not reach the local model server at http://127.0.0.1:11434/v1, so this is Athena's own list"
    )


def test_a_local_address_off_this_computer_is_never_asked(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ATHENA_LOCAL_URL", "https://models.example/v1")
    transport, seen = mock(lambda _: httpx.Response(200, json={"models": []}))
    listed = listing("local", KeyStore(None, seal=MemorySeal()), transport=transport)
    assert listed["source"] == "declared" and "ATHENA_LOCAL_URL" in listed["reason"]
    assert not seen


# --- when nothing is asked, or the asking fails ------------------------------------------------------


def _never(request: httpx.Request) -> httpx.Response:
    raise AssertionError(f"nothing is sent: {request.url}")


def test_without_a_key_nothing_is_asked_and_the_reason_says_how() -> None:
    listed = listing("openai_api", KeyStore(None, seal=MemorySeal()), transport=httpx.MockTransport(_never))
    assert listed["source"] == "declared"
    assert (
        listed["reason"].startswith("There is no OpenAI key")
        and "asked for its models on your key" in listed["reason"]
    )
    assert ids(listed)[0] == "gpt-6.2-sol" and listed["models"][0]["default"] is True
    assert all(m["id"].startswith("gpt-6") and m["note"].startswith("est. $") for m in listed["models"])


def test_under_local_only_nothing_is_asked_of_a_provider() -> None:
    listed = listing("claude_api", keyed(), local_only=True, transport=httpx.MockTransport(_never))
    assert listed["source"] == "declared" and listed["reason"].startswith("Local-only is on")
    assert listed["reason"].endswith("Nothing was asked of it")
    assert {m["label"] for m in listed["models"]} >= {"Claude Sonnet 5.5", "Claude Opus 5.6"}


def test_an_address_off_the_manifest_is_never_asked(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_BASE_URL", "https://elsewhere.example/v1")
    listed = listing("openai_api", keyed("openai"), transport=httpx.MockTransport(_never))
    assert listed["source"] == "declared" and "OPENAI_BASE_URL" in listed["reason"]


@pytest.mark.parametrize(
    ("answer", "says"),
    [
        (
            httpx.Response(401, json={"error": {"message": f"Incorrect API key provided: {KEY[:8]}"}}),
            "OpenAI refused the key",
        ),
        (httpx.Response(200, text="not json"), "OpenAI sent a list Athena could not read"),
        (httpx.Response(200, json={"data": "nope"}), "OpenAI sent a list Athena could not read"),
        (
            httpx.Response(307, headers={"location": "https://elsewhere.example/models"}),
            "redirect to elsewhere.example",
        ),
    ],
)
def test_a_list_that_could_not_be_fetched_says_why(answer: httpx.Response, says: str) -> None:
    listed = listing("openai_api", keyed("openai"), transport=httpx.MockTransport(lambda _: answer))
    assert listed["source"] == "declared" and says in listed["reason"]
    assert listed["reason"].endswith("so this is Athena's own list")
    assert KEY[:8] not in json.dumps(listed)


def test_a_locked_key_is_not_read(monkeypatch: pytest.MonkeyPatch) -> None:
    keys = keyed("openai")
    monkeypatch.setattr(keys, "locked", lambda provider: provider == "openai")
    listed = listing("openai_api", keys, transport=httpx.MockTransport(_never))
    assert listed["source"] == "declared" and listed["reason"]


# --- the engines with Athena's own list -------------------------------------------------------------


def test_claude_code_offers_its_three_names() -> None:
    listed = listing("claude_code", KeyStore(None, seal=MemorySeal()))
    assert listed["source"] == "declared" and ids(listed) == ["sonnet", "opus", "haiku"]
    assert listed["models"][0]["default"] is True
    assert listed["reason"] == "Athena's own list: Claude Code has no command that lists its models"


@pytest.mark.parametrize("engine", ["muse", "muse_code", "scripted"])
def test_the_others_say_their_list_is_athena_s_own(engine: Any) -> None:
    listed = listing(engine, KeyStore(None, seal=MemorySeal()))
    assert listed["source"] == "declared" and listed["reason"] and listed["models"]
    assert sum(1 for m in listed["models"] if m.get("default")) == 1


def test_a_plan_engine_s_models_are_inside_the_plan() -> None:
    assert all(m["note"] == "inside your plan" for m in declared("muse_code"))
    assert all(m["note"].startswith("est. $") for m in declared("muse"))


def test_a_planned_engine_lists_nothing_and_says_why(monkeypatch: pytest.MonkeyPatch) -> None:
    reason = "Not built yet: the engines track builds this engine."
    monkeypatch.setitem(PLANNED, "codex", reason)
    listed = listing("codex", KeyStore(None, seal=MemorySeal()))
    assert listed == {"engine": "codex", "models": [], "source": "declared", "reason": reason}


def test_codex_not_installed_says_why_beside_athena_s_own_list(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("athena.engine.cli.which", lambda name: None)
    listed = listing("codex", KeyStore(None, seal=MemorySeal()))
    assert listed["source"] == "declared" and ids(listed) == ["gpt-6.2-sol"]
    assert listed["reason"] == "Codex is not installed here, so it cannot list its models"


def test_codex_s_own_list_is_read() -> None:
    catalog = json.dumps(
        {
            "models": [
                {"slug": "gpt-6.2-sol", "display_name": "GPT-6.2 Sol", "visibility": "list", "priority": 2},
                {
                    "slug": "gpt-6.3-astra",
                    "display_name": "GPT-6.3 Astra",
                    "visibility": "list",
                    "priority": 1,
                },
                {"slug": "internal", "display_name": "Hidden", "visibility": "hide", "priority": 0},
            ]
        }
    )
    found = codex_models(catalog, "gpt-6.2-sol")
    assert [m["id"] for m in found] == ["gpt-6.2-sol", "gpt-6.3-astra"]
    assert found[0]["default"] is True and found[0]["note"] == "Inside your plan."
    with pytest.raises(EngineError):
        codex_models("not json", "gpt-6.2-sol")


def test_codex_is_asked_without_openai_variables(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("athena.engine.cli.which", lambda name: "/bin/codex" if name == "codex" else None)
    monkeypatch.setenv("OPENAI_API_KEY", KEY)
    calls: list[CliCall] = []

    def fake(call: CliCall) -> CliResult:
        calls.append(call)
        row = {"slug": "gpt-6.2-sol", "display_name": "GPT-6.2 Sol", "visibility": "list"}
        return CliResult([json.dumps({"models": [row]})], "", 0)

    listed = listing("codex", KeyStore(None, seal=MemorySeal()), runner=fake)
    assert listed["source"] == "provider" and ids(listed) == ["gpt-6.2-sol"]
    assert calls[0].argv == ["/bin/codex", "debug", "models"] and "OPENAI_API_KEY" not in calls[0].env


# --- the route ---------------------------------------------------------------------------------------


def test_the_route_answers_the_listing(client: TestClient) -> None:
    client.post("/engine/key", json={"key": KEY, "provider": "anthropic"})
    routes_turn.TRANSPORT = mock(anthropic_page)[0]
    resp = client.get("/engines/claude_api/models")
    assert resp.status_code == 200
    body = resp.json()
    assert body["engine"] == "claude_api" and body["source"] == "provider" and body["models"]
    assert KEY not in resp.text


def test_the_route_follows_local_only(client: TestClient) -> None:
    client.post("/engine/key", json={"key": KEY, "provider": "anthropic"})
    client.post("/settings/local-only", json={"local_only": True})
    routes_turn.TRANSPORT = httpx.MockTransport(_never)
    assert client.get("/engines/claude_api/models").json()["source"] == "declared"


def test_an_unknown_engine_is_not_found(client: TestClient) -> None:
    resp = client.get("/engines/gpt-9000/models")
    assert resp.status_code == 404 and resp.json()["error"] == "unknown_ref"

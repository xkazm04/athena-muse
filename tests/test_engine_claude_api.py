"""The Claude API engine (Anthropic's Messages API over httpx) and one sealed key per provider (ADR 0033
as amended, ADR 0034). Every call here goes to a mock transport: no test reaches the real API."""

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
from athena.engine import EngineError, TextDelta, ToolCall, Usage, build_engine, options, status
from athena.engine.claude_api import API_VERSION, MAX_TOKENS, ClaudeApiEngine
from athena.engine.prices import estimate
from athena.errors import ApiError
from athena.keys import KeyStore

KEY = "sk-ant-test-0123"


@pytest.fixture(autouse=True)
def _clean(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.delenv("META_API_KEY", raising=False)
    routes_turn.TRANSPORT = None
    yield
    routes_turn.TRANSPORT = None


def sse(*events: dict[str, Any]) -> httpx.Response:
    body = "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events)
    return httpx.Response(200, content=body.encode(), headers={"content-type": "text/event-stream"})


def start(input_tokens: int = 10, **cache: int) -> dict[str, Any]:
    usage = {"input_tokens": input_tokens, "output_tokens": 1, **cache}
    return {"type": "message_start", "message": {"id": "msg_1", "model": "claude-sonnet-5-5", "usage": usage}}


def block(index: int, content: dict[str, Any]) -> dict[str, Any]:
    return {"type": "content_block_start", "index": index, "content_block": content}


def delta(index: int, step: dict[str, Any]) -> dict[str, Any]:
    return {"type": "content_block_delta", "index": index, "delta": step}


def stop_block(index: int) -> dict[str, Any]:
    return {"type": "content_block_stop", "index": index}


def end(stop_reason: str = "end_turn", output_tokens: int = 7) -> list[dict[str, Any]]:
    return [
        {
            "type": "message_delta",
            "delta": {"stop_reason": stop_reason},
            "usage": {"output_tokens": output_tokens},
        },
        {"type": "message_stop"},
    ]


def said(text: str, **kw: Any) -> list[dict[str, Any]]:
    """A whole streamed answer of one text block."""
    return [
        start(**kw),
        block(0, {"type": "text", "text": ""}),
        delta(0, {"type": "text_delta", "text": text}),
        stop_block(0),
        *end(),
    ]


def engine(
    handler: Callable[[httpx.Request], httpx.Response], model: str = "claude-sonnet-5-5"
) -> ClaudeApiEngine:
    # A retry waits for nothing here: the waits themselves are checked in the hardening tests.
    return ClaudeApiEngine(KEY, model=model, transport=httpx.MockTransport(handler), wait=lambda _s: None)


TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "recall",
            "description": "Look in memory",
            "parameters": {"type": "object", "properties": {"q": {"type": "string"}}, "required": ["q"]},
        },
    }
]


# --- the request ----------------------------------------------------------------------------------


def test_a_turn_is_sent_as_a_messages_request_with_the_key_in_its_header() -> None:
    seen: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        return sse(*said("Hello"))

    messages = [
        {"role": "system", "content": "You are Athena."},
        {"role": "user", "content": "hi"},
        {"role": "assistant", "content": "Hello again."},
        {"role": "user", "content": "what next?"},
    ]
    chunks = list(engine(handler).complete(messages, TOOLS))
    assert [c for c in chunks if isinstance(c, TextDelta)] == [TextDelta("Hello")]
    req = seen[0]
    assert req.method == "POST" and str(req.url) == "https://api.anthropic.com/v1/messages"
    assert req.headers["x-api-key"] == KEY and req.headers["anthropic-version"] == API_VERSION
    assert "authorization" not in req.headers
    body = json.loads(req.content)
    assert (
        body["model"] == "claude-sonnet-5-5" and body["stream"] is True and body["max_tokens"] == MAX_TOKENS
    )
    assert body["system"] == "You are Athena."
    assert body["messages"] == [
        {"role": "user", "content": [{"type": "text", "text": "hi"}]},
        {"role": "assistant", "content": [{"type": "text", "text": "Hello again."}]},
        {"role": "user", "content": [{"type": "text", "text": "what next?"}]},
    ]
    assert body["tools"] == [
        {
            "name": "recall",
            "description": "Look in memory",
            "input_schema": {"type": "object", "properties": {"q": {"type": "string"}}, "required": ["q"]},
        }
    ]
    # Forced tool use is refused by the current models, and sampling settings by the API version.
    for absent in ("tool_choice", "temperature", "top_p", "top_k", "fallbacks"):
        assert absent not in body


def test_a_history_that_opens_on_athenas_line_starts_at_the_person() -> None:
    e = ClaudeApiEngine(KEY)
    body = e.request(
        [
            {"role": "system", "content": "frame"},
            {"role": "assistant", "content": "Welcome back."},
            {"role": "user", "content": "hi"},
            {"role": "user", "content": "are you there?"},
        ],
        [],
    )
    assert body["messages"] == [
        {
            "role": "user",
            "content": [{"type": "text", "text": "hi"}, {"type": "text", "text": "are you there?"}],
        }
    ]
    assert "tools" not in body


# --- the answer -----------------------------------------------------------------------------------


def test_text_streams_and_usage_counts_every_input_token() -> None:
    events = [
        start(input_tokens=100, cache_read_input_tokens=50, cache_creation_input_tokens=0),
        block(0, {"type": "text", "text": ""}),
        delta(0, {"type": "text_delta", "text": "Hel"}),
        {"type": "ping"},
        delta(0, {"type": "text_delta", "text": "lo"}),
        stop_block(0),
        *end(output_tokens=12),
    ]
    chunks = list(engine(lambda _r: sse(*events)).complete([{"role": "user", "content": "hi"}], []))
    # every input token, and which of them the cache served, priced at its own rate (ADR 0062)
    assert chunks == [TextDelta("Hel"), TextDelta("lo"), Usage(150, 12, cache_read_tokens=50)]


def test_a_tool_call_is_assembled_from_its_json_fragments() -> None:
    events = [
        start(),
        block(0, {"type": "text", "text": ""}),
        delta(0, {"type": "text_delta", "text": "Looking."}),
        stop_block(0),
        block(1, {"type": "tool_use", "id": "toolu_1", "name": "recall", "input": {}}),
        delta(1, {"type": "input_json_delta", "partial_json": '{"q": "ga'}),
        delta(1, {"type": "input_json_delta", "partial_json": 'rden"}'}),
        stop_block(1),
        *end("tool_use"),
    ]
    chunks = list(engine(lambda _r: sse(*events)).complete([{"role": "user", "content": "hi"}], TOOLS))
    assert chunks == [TextDelta("Looking."), ToolCall("toolu_1", "recall", {"q": "garden"}), Usage(10, 7)]


def test_thinking_comes_back_unchanged_with_the_tool_results() -> None:
    """The reply that called a tool is replayed as the API sent it, thinking and signature included, and
    the tool's result rides in the next user message."""
    bodies: list[dict[str, Any]] = []
    first = [
        start(),
        block(0, {"type": "thinking", "thinking": "", "signature": ""}),
        delta(0, {"type": "thinking_delta", "thinking": ""}),
        delta(0, {"type": "signature_delta", "signature": "sig-abc"}),
        stop_block(0),
        block(1, {"type": "tool_use", "id": "toolu_9", "name": "recall", "input": {}}),
        delta(1, {"type": "input_json_delta", "partial_json": '{"q": "x"}'}),
        stop_block(1),
        *end("tool_use"),
    ]

    def handler(req: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(req.content))
        return sse(*(first if len(bodies) == 1 else said("Found it.")))

    e = engine(handler)
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": "frame"},
        {"role": "user", "content": "find x"},
    ]
    calls = [c for c in e.complete(messages, TOOLS) if isinstance(c, ToolCall)]
    assert calls == [ToolCall("toolu_9", "recall", {"q": "x"})]
    # The turn appends the call and its result in Chat Completions shapes, as turn.py does.
    messages.append(
        {
            "role": "assistant",
            "content": None,
            "tool_calls": [
                {
                    "id": "toolu_9",
                    "type": "function",
                    "function": {"name": "recall", "arguments": '{"q": "x"}'},
                }
            ],
        }
    )
    messages.append({"role": "tool", "tool_call_id": "toolu_9", "content": "x is in the shed"})
    assert [c for c in e.complete(messages, TOOLS) if isinstance(c, TextDelta)] == [TextDelta("Found it.")]
    replay = bodies[1]["messages"]
    assert replay[1] == {
        "role": "assistant",
        "content": [
            {"type": "thinking", "thinking": "", "signature": "sig-abc"},
            {"type": "tool_use", "id": "toolu_9", "name": "recall", "input": {"q": "x"}},
        ],
    }
    assert replay[2] == {
        "role": "user",
        "content": [{"type": "tool_result", "tool_use_id": "toolu_9", "content": "x is in the shed"}],
    }
    assert bodies[1]["system"] == bodies[0]["system"] and bodies[1]["tools"] == bodies[0]["tools"]


def test_a_reply_the_engine_did_not_see_is_rebuilt_from_its_calls() -> None:
    body = ClaudeApiEngine(KEY).request(
        [
            {"role": "user", "content": "go"},
            {
                "role": "assistant",
                "content": "On it.",
                "tool_calls": [
                    {"id": "c1", "type": "function", "function": {"name": "recall", "arguments": "{}"}}
                ],
            },
            {"role": "tool", "tool_call_id": "c1", "content": ""},
        ],
        TOOLS,
    )
    assert body["messages"][1:] == [
        {
            "role": "assistant",
            "content": [
                {"type": "text", "text": "On it."},
                {"type": "tool_use", "id": "c1", "name": "recall", "input": {}},
            ],
        },
        {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "c1"}]},
    ]


def test_a_refusal_stops_the_turn_in_plain_words() -> None:
    events = [*said("I can")[:-2], *end("refusal")]
    e = engine(lambda _r: sse(*events))
    with pytest.raises(EngineError) as err:
        list(e.complete([{"role": "user", "content": "hi"}], []))
    assert "Claude declined to go on with this" in err.value.reason
    assert "does not hand a refused turn to another model" in err.value.reason


def test_a_reply_cut_short_runs_none_of_its_tool_calls() -> None:
    events = [
        start(),
        block(0, {"type": "tool_use", "id": "toolu_2", "name": "recall", "input": {}}),
        delta(0, {"type": "input_json_delta", "partial_json": '{"q": "unfin'}),
        stop_block(0),
        *end("max_tokens"),
    ]
    chunks = list(engine(lambda _r: sse(*events)).complete([{"role": "user", "content": "hi"}], TOOLS))
    assert not [c for c in chunks if isinstance(c, ToolCall)] and chunks[-1] == Usage(10, 7)
    # ADR 0059: it says it was cut off, rather than end as if it had finished.
    note = chunks[0]
    assert isinstance(note, TextDelta) and "cut off" in note.text and "not run" in note.text


def test_an_error_in_the_stream_or_a_stream_cut_off_is_said_plainly() -> None:
    overloaded = [start(), {"type": "error", "error": {"type": "overloaded_error", "message": "Overloaded"}}]
    with pytest.raises(EngineError) as err:
        list(engine(lambda _r: sse(*overloaded)).complete([{"role": "user", "content": "hi"}], []))
    assert err.value.reason == "Anthropic is overloaded; try again in a minute"
    cut = said("Hel")[:-2]  # no message_delta, no message_stop
    with pytest.raises(EngineError) as err:
        list(engine(lambda _r: sse(*cut)).complete([{"role": "user", "content": "hi"}], []))
    assert err.value.reason == "Anthropic's answer was cut off before it finished"


@pytest.mark.parametrize(
    ("code", "says"),
    [
        (401, "Anthropic refused the key"),
        (402, "has no credit left"),
        (404, "Anthropic has no model claude-sonnet-5-5"),
        (429, "Anthropic is rate limiting"),
        (529, "Anthropic is overloaded"),
        (500, "Anthropic answered with an error (500)"),
    ],
)
def test_http_errors_are_said_plainly_and_never_echo_the_key(code: int, says: str) -> None:
    def handler(_r: httpx.Request) -> httpx.Response:
        return httpx.Response(code, json={"type": "error", "error": {"type": "x", "message": KEY}})

    with pytest.raises(EngineError) as err:
        list(engine(handler).complete([{"role": "user", "content": "hi"}], []))
    assert says in err.value.reason and KEY not in err.value.reason


def test_an_unreachable_api_is_said_plainly() -> None:
    def handler(req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route", request=req)

    with pytest.raises(EngineError) as err:
        list(engine(handler).complete([{"role": "user", "content": "hi"}], []))
    assert err.value.reason == "Could not reach Anthropic"
    assert engine(handler).probe() == {"ok": False, "error": "Could not reach Anthropic"}


def test_an_answer_that_was_not_streamed_is_read_whole() -> None:
    whole = {
        "id": "msg_2",
        "type": "message",
        "content": [
            {"type": "text", "text": "One moment."},
            {"type": "tool_use", "id": "toolu_3", "name": "recall", "input": {"q": "y"}},
        ],
        "stop_reason": "tool_use",
        "usage": {"input_tokens": 20, "output_tokens": 4},
    }
    chunks = list(
        engine(lambda _r: httpx.Response(200, json=whole)).complete([{"role": "user", "content": "hi"}], [])
    )
    assert chunks == [TextDelta("One moment."), ToolCall("toolu_3", "recall", {"q": "y"}), Usage(20, 4)]


def test_the_probe_reads_the_models_card_and_spends_no_token() -> None:
    seen: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        return httpx.Response(200, json={"id": "claude-sonnet-5-5", "type": "model"})

    result = engine(handler).probe()
    assert result["ok"] is True and result["model"] == "claude-sonnet-5-5"
    assert seen[0].method == "GET" and seen[0].url.path == "/v1/models/claude-sonnet-5-5"
    refused = engine(lambda _r: httpx.Response(401, json={})).probe()
    assert refused == {"ok": False, "error": "Anthropic refused the key"}


def test_the_engine_never_shows_its_key() -> None:
    e = ClaudeApiEngine(KEY)
    assert KEY not in repr(e) and "***" in repr(e)


def test_claude_calls_are_priced_as_estimates() -> None:
    assert estimate("claude-sonnet-5-5", 1_000_000, 1_000_000) == 12.0
    assert estimate("claude-opus-5-5", 1_000_000, 0) == 4.0
    assert estimate("claude-haiku-5-5", 100_000, 0) == pytest.approx(0.01)
    assert estimate("claude-haiku-5-5", 200_000, 0) == pytest.approx(0.1)  # the long-prompt rate


# --- one key per provider -------------------------------------------------------------------------


def test_each_provider_keeps_its_own_sealed_key(monkeypatch: pytest.MonkeyPatch) -> None:
    keys = KeyStore(None, seal=MemorySeal())
    keys.save("meta-key-1")
    keys.save(KEY, "anthropic")
    assert keys.get() == "meta-key-1" and keys.get("meta") == "meta-key-1" and keys.get("anthropic") == KEY
    assert keys.sources() == {"meta": "memory", "anthropic": "memory", "openai": "absent"}
    keys.delete("anthropic")
    assert keys.get("anthropic") is None and keys.get() == "meta-key-1"
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-env")
    assert keys.get("anthropic") == "sk-ant-env" and keys.source("anthropic") == "env"
    assert keys.source("meta") == "memory"
    assert "meta-key-1" not in repr(keys) and "sk-ant-env" not in repr(keys)


def test_with_no_seal_the_anthropic_key_is_refused_with_its_own_variable() -> None:
    keys = KeyStore(None)
    keys._seal = None  # a computer with no seal at all
    with pytest.raises(ApiError) as err:
        keys.save(KEY, "anthropic")
    assert err.value.reason.endswith("set ANTHROPIC_API_KEY instead")


def test_the_key_route_takes_a_provider_and_settings_says_where_each_key_rests(client: TestClient) -> None:
    view = client.get("/settings").json()
    assert view["keys"] == {"meta": "absent", "anthropic": "absent", "openai": "absent"}
    status_after = client.post("/engine/key", json={"key": KEY, "provider": "anthropic"}).json()
    assert status_after["key"] == "absent"  # the lamp's key is still Meta's
    assert client.get("/settings").json()["keys"] == {
        "meta": "absent",
        "anthropic": "memory",
        "openai": "absent",
    }
    client.post("/engine/key", json={"key": "meta-key-2"})  # no provider: Meta's, as before
    assert client.get("/settings").json()["keys"] == {
        "meta": "memory",
        "anthropic": "memory",
        "openai": "absent",
    }
    assert client.delete("/engine/key?provider=anthropic").status_code == 200
    assert client.get("/settings").json()["keys"] == {
        "meta": "memory",
        "anthropic": "absent",
        "openai": "absent",
    }
    bad = client.post("/engine/key", json={"key": KEY, "provider": "mistral"})
    assert (
        bad.status_code == 400 and "provider must be one of meta, anthropic, openai" in bad.json()["reason"]
    )
    assert KEY not in client.get("/settings").text


# --- choosing it ----------------------------------------------------------------------------------


def test_an_anthropic_key_alone_never_makes_claude_the_engine(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", KEY)
    keys = KeyStore(None, seal=MemorySeal())
    assert status(keys)["engine"] == "scripted"
    offered = {o["id"]: o for o in options(keys)}
    assert offered["claude_api"]["readiness"] == "ready"
    assert offered["claude_api"]["provider"] == "Anthropic" and offered["claude_api"]["hosts"] == [
        "api.anthropic.com"
    ]
    assert offered["claude_api"]["billing"] == "own_key" and offered["claude_api"]["destination"] == "cloud"


def test_chosen_without_a_key_it_stops_and_asks() -> None:
    keys = KeyStore(None, seal=MemorySeal())
    keys.save("meta-key-3")  # Muse could run; it does not take the turn
    with pytest.raises(EngineError) as err:
        build_engine(keys, stored="claude_api")
    assert err.value.reason.startswith(
        "Claude API is chosen in Settings but cannot run here: there is no Anthropic key"
    )
    offered = {o["id"]: o for o in options(keys)}
    assert offered["claude_api"]["readiness"] == "no_key"
    assert "ANTHROPIC_API_KEY" in offered["claude_api"]["reason"]


def test_chosen_with_a_key_it_builds_on_the_default_model(monkeypatch: pytest.MonkeyPatch) -> None:
    keys = KeyStore(None, seal=MemorySeal())
    keys.save(KEY, "anthropic")
    built = build_engine(keys, stored="claude_api")
    assert isinstance(built, ClaudeApiEngine) and built.model == "claude-sonnet-5-5"
    monkeypatch.setenv("ATHENA_MODEL", "claude-opus-5-5")
    assert build_engine(keys, stored="claude_api").model == "claude-opus-5-5"


@pytest.mark.parametrize("url", ["https://proxy.example.com", "http://api.anthropic.com"])
def test_an_address_off_its_manifest_is_refused(monkeypatch: pytest.MonkeyPatch, url: str) -> None:
    monkeypatch.setenv("ANTHROPIC_BASE_URL", url)
    keys = KeyStore(None, seal=MemorySeal())
    keys.save(KEY, "anthropic")
    with pytest.raises(EngineError) as err:
        build_engine(keys, stored="claude_api")
    assert err.value.reason.startswith("ANTHROPIC_BASE_URL ")


def test_local_only_refuses_it() -> None:
    keys = KeyStore(None, seal=MemorySeal())
    keys.save(KEY, "anthropic")
    with pytest.raises(EngineError) as err:
        build_engine(keys, stored="claude_api", local_only=True)
    assert (
        "Local-only is on, and Claude API sends your words off this computer (to Anthropic)"
        in err.value.reason
    )


def test_a_turn_runs_on_the_claude_api_and_is_priced_as_an_estimate(
    client: TestClient, daemon: Daemon
) -> None:
    sent: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        sent.append(req)
        return sse(*said("Hi from Claude", input_tokens=1000))

    routes_turn.TRANSPORT = httpx.MockTransport(handler)
    client.post("/engine/key", json={"key": KEY, "provider": "anthropic"})
    view = client.post("/settings/engine", json={"engine": "claude_api"}).json()
    assert view["engine"] == "claude_api" and "blocked" not in view
    lines = [
        json.loads(x) for x in client.post("/run", json={"text": "hi", "space_id": ""}).text.splitlines()
    ]
    assert lines[0]["type"] == "start" and lines[0]["engine"] == "claude_api"
    assert any(e.get("delta") == "Hi from Claude" for e in lines)
    assert sent and all(r.url.host == "api.anthropic.com" for r in sent)
    row = daemon.ledger.page(10)["rows"][0]
    assert row["engine"] == "claude_api" and row["model"] == "claude-sonnet-5-5"
    assert row["cost_estimated"] is True and row["cost_usd"] == pytest.approx((1000 * 2 + 7 * 10) / 1_000_000)

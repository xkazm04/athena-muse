"""OpenAI's API on the person's key (ADR 0095): Chat Completions over httpx, chosen only by the person,
metered as an estimate, refused under local-only, and failing closed. Every call here goes to a mock
transport: no test reaches the real API."""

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
from athena.engine.cli import child_env
from athena.engine.openai_api import CUT_OFF, FILTERED, MAX_TOKENS, NO_CREDIT, REFUSED, OpenAiEngine
from athena.engine.prices import estimate
from athena.keys import KeyStore

KEY = "sk-synthetic-openai-0123"


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    routes_turn.TRANSPORT = None
    yield
    routes_turn.TRANSPORT = None


def sse(*chunks: Any, done: bool = True) -> httpx.Response:
    body = "".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + ("data: [DONE]\n\n" if done else "")
    return httpx.Response(200, content=body.encode(), headers={"content-type": "text/event-stream"})


def delta(finish: str | None = None, **d: Any) -> dict[str, Any]:
    return {"choices": [{"index": 0, "delta": d, "finish_reason": finish}]}


def usage(prompt: int = 12, completion: int = 5, cached: int = 0, wrote: int = 0) -> dict[str, Any]:
    details = {"cached_tokens": cached, "cache_write_tokens": wrote}
    return {
        "choices": [],
        "usage": {"prompt_tokens": prompt, "completion_tokens": completion, "prompt_tokens_details": details},
    }


def said(text: str, **kw: Any) -> list[dict[str, Any]]:
    return [delta(content=text), delta("stop"), usage(**kw)]


def engine(handler: Callable[[httpx.Request], httpx.Response], model: str = "gpt-6.2-sol") -> OpenAiEngine:
    waits: list[float] = []
    built = OpenAiEngine(KEY, model=model, transport=httpx.MockTransport(handler), wait=waits.append)
    built.waits = waits  # type: ignore[attr-defined]
    return built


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


def test_a_turn_is_sent_as_chat_completions_with_the_key_as_its_bearer() -> None:
    seen: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        return sse(*said("Hello"))

    messages = [{"role": "system", "content": "You are Athena."}, {"role": "user", "content": "hi"}]
    chunks = list(engine(handler).complete(messages, TOOLS))
    assert [c for c in chunks if isinstance(c, TextDelta)] == [TextDelta("Hello")]
    req = seen[0]
    assert req.method == "POST" and str(req.url) == "https://api.openai.com/v1/chat/completions"
    assert req.headers["authorization"] == f"Bearer {KEY}"
    body = json.loads(req.content)
    assert body["model"] == "gpt-6.2-sol" and body["tools"] == TOOLS
    assert body["messages"] == [
        {"role": "developer", "content": "You are Athena."},  # current models take `developer`
        {"role": "user", "content": "hi"},
    ]
    assert body["max_completion_tokens"] == MAX_TOKENS and "max_tokens" not in body
    assert body["stream"] is True and body["stream_options"] == {"include_usage": True}
    assert messages[0]["role"] == "system"  # the turn's own list is not changed


def test_no_tools_sends_no_tools_field() -> None:
    seen: list[dict[str, Any]] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(json.loads(req.content))
        return sse(*said("ok"))

    list(engine(handler).complete([{"role": "user", "content": "hi"}], []))
    assert "tools" not in seen[0]


# --- the answer -----------------------------------------------------------------------------------


def test_text_a_split_tool_call_and_usage_with_the_cache_counts() -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        return sse(
            delta(content="Hel"),
            delta(content="lo"),
            delta(tool_calls=[{"index": 0, "id": "c1", "function": {"name": "recall", "arguments": '{"q'}}]),
            delta(tool_calls=[{"index": 0, "function": {"arguments": '": "tea"}'}}]),
            delta("tool_calls"),
            usage(1200, 40, cached=1000, wrote=0),
        )

    out = list(engine(handler).complete([{"role": "user", "content": "hi"}], TOOLS))
    assert [c.text for c in out if isinstance(c, TextDelta)] == ["Hel", "lo"]
    assert ToolCall("c1", "recall", {"q": "tea"}) in out
    assert out[-1] == Usage(1200, 40, cache_read_tokens=1000, cache_write_tokens=0)


def test_usage_not_reported_is_unknown_never_zero() -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        return sse(delta(content="hi"), delta("stop"), {"choices": [], "usage": {"prompt_tokens": 3}})

    out = list(engine(handler).complete([{"role": "user", "content": "hi"}], []))
    assert not [c for c in out if isinstance(c, Usage)]


def test_a_reply_cut_at_its_length_runs_none_of_its_tool_calls_and_says_so() -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        return sse(
            delta(content="Let me look"),
            delta(tool_calls=[{"index": 0, "id": "c1", "function": {"name": "recall", "arguments": '{"q'}}]),
            delta("length"),
            usage(),
        )

    out = list(engine(handler).complete([{"role": "user", "content": "hi"}], TOOLS))
    assert not [c for c in out if isinstance(c, ToolCall)]
    note = [c.text for c in out if isinstance(c, TextDelta)][-1]
    assert "cut off" in note and str(MAX_TOKENS) in note and "was not run" in note
    assert isinstance(out[-1], Usage)


@pytest.mark.parametrize(
    ("chunks", "says"),
    [
        ([delta(refusal="I can't help with that."), delta("stop")], REFUSED),
        ([delta(content="Par"), delta("content_filter")], FILTERED),
    ],
)
def test_a_refusal_or_the_filter_stops_the_turn_in_plain_words(chunks: list[Any], says: str) -> None:
    with pytest.raises(EngineError) as err:
        list(engine(lambda _r: sse(*chunks)).complete([{"role": "user", "content": "hi"}], []))
    assert err.value.reason == says


def test_an_answer_cut_off_before_it_finished_is_said() -> None:
    with pytest.raises(EngineError) as err:
        list(engine(lambda _r: sse(delta(content="Hel"), done=False)).complete([], []))
    assert err.value.reason == CUT_OFF


def test_an_error_in_the_stream_names_its_code_never_its_message() -> None:
    error = {"error": {"message": f"key {KEY[:8]} was bad", "code": "server_error"}}
    with pytest.raises(EngineError) as err:
        list(engine(lambda _r: sse(delta(content="Hel"), error)).complete([], []))
    assert err.value.reason == "OpenAI stopped the answer with an error (server_error)"


def test_an_answer_that_was_not_streamed_is_read_whole() -> None:
    whole = {
        "choices": [
            {
                "message": {
                    "content": "Hi",
                    "tool_calls": [{"id": "c9", "function": {"name": "recall", "arguments": '{"q":"x"}'}}],
                },
                "finish_reason": "tool_calls",
            }
        ],
        "usage": {"prompt_tokens": 4, "completion_tokens": 2},
    }
    out = list(engine(lambda _r: httpx.Response(200, json=whole)).complete([], []))
    assert out == [TextDelta("Hi"), ToolCall("c9", "recall", {"q": "x"}), Usage(4, 2)]


# --- failing closed -------------------------------------------------------------------------------


def _error(status: int, code: str, headers: dict[str, str] | None = None) -> httpx.Response:
    # OpenAI's own message for a wrong key repeats part of it: it must never be quoted.
    body = {"error": {"message": f"Incorrect API key provided: {KEY[:6]}***", "type": "x", "code": code}}
    return httpx.Response(status, json=body, headers=headers or {})


@pytest.mark.parametrize(
    ("status", "code", "says"),
    [
        (401, "invalid_api_key", "OpenAI refused the key"),
        (
            404,
            "model_not_found",
            "OpenAI has no model gpt-6.2-sol for this key; "
            "change the model in Settings or on the project's page",
        ),
        (
            400,
            "context_length_exceeded",
            "This conversation is too long for gpt-6.2-sol. "
            "Start a new project, or choose a model with more room in "
            "Settings or on the project's page.",
        ),
        (400, "invalid_value", "OpenAI turned the request away (400, invalid_value)"),
        (429, "insufficient_quota", NO_CREDIT),
    ],
)
def test_errors_are_said_plainly_never_retried_and_never_echo_the_key(
    status: int, code: str, says: str
) -> None:
    calls: list[int] = []

    def handler(_: httpx.Request) -> httpx.Response:
        calls.append(1)
        return _error(status, code)

    with pytest.raises(EngineError) as err:
        list(engine(handler).complete([{"role": "user", "content": "hi"}], []))
    assert err.value.reason == says and KEY[:6] not in err.value.reason
    assert len(calls) == 1


def test_a_rate_limit_is_tried_again_on_the_same_model_after_the_wait_asked_for() -> None:
    bodies: list[dict[str, Any]] = []
    answers = iter([_error(429, "rate_limit_exceeded", {"retry-after": "3"}), sse(*said("ok"))])

    def handler(req: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(req.content))
        return next(answers)

    built = engine(handler)
    out = list(built.complete([{"role": "user", "content": "hi"}], []))
    assert TextDelta("ok") in out
    assert built.waits == [3.0]  # type: ignore[attr-defined]
    assert bodies[0] == bodies[1] and bodies[1]["model"] == "gpt-6.2-sol"


def test_a_failing_api_is_tried_at_most_twice_more_then_says_why() -> None:
    calls: list[int] = []

    def handler(_: httpx.Request) -> httpx.Response:
        calls.append(1)
        return _error(500, "server_error")

    with pytest.raises(EngineError) as err:
        list(engine(handler).complete([{"role": "user", "content": "hi"}], []))
    assert len(calls) == 3
    assert err.value.reason.startswith("OpenAI answered with an error (500) (tried 3 times on gpt-6.2-sol")


def test_openai_saying_not_to_retry_is_obeyed() -> None:
    calls: list[int] = []

    def handler(_: httpx.Request) -> httpx.Response:
        calls.append(1)
        return _error(503, "server_error", {"x-should-retry": "false"})

    with pytest.raises(EngineError):
        list(engine(handler).complete([], []))
    assert len(calls) == 1


def test_a_redirect_is_not_followed() -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(307, headers={"location": "https://elsewhere.example/v1/chat/completions"})

    with pytest.raises(EngineError) as err:
        list(engine(handler).complete([], []))
    assert "redirect to elsewhere.example" in err.value.reason


def test_an_unreachable_api_is_said_plainly() -> None:
    def handler(req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down", request=req)

    with pytest.raises(EngineError) as err:
        list(engine(handler).complete([], []))
    assert err.value.reason == "Could not reach OpenAI"


def test_the_probe_reads_the_models_card_and_spends_no_token() -> None:
    seen: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        return httpx.Response(200, json={"id": "gpt-6.2-sol", "object": "model"})

    result = engine(handler).probe()
    assert result["ok"] is True and result["model"] == "gpt-6.2-sol"
    assert seen[0].method == "GET" and seen[0].url.path == "/v1/models/gpt-6.2-sol"
    assert engine(lambda _r: _error(401, "invalid_api_key")).probe() == {
        "ok": False,
        "error": "OpenAI refused the key",
    }


def test_the_engine_never_shows_its_key() -> None:
    assert KEY not in repr(engine(lambda _r: sse()))


def test_a_cli_child_never_inherits_the_openai_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", KEY)
    assert "OPENAI_API_KEY" not in child_env()


# --- prices ---------------------------------------------------------------------------------------


def test_openai_calls_are_priced_as_estimates_with_the_cache_and_the_long_rates() -> None:
    assert estimate("gpt-6.2-sol", 200_000, 100_000) == pytest.approx(0.40 + 1.00)
    # 150,000 of 200,000 input tokens read from the cache, at $0.10
    assert estimate("gpt-6.2-sol", 200_000, 0, cache_read=150_000) == pytest.approx(0.10 + 0.015)
    # past 272,000 input tokens every token is at the long rate
    assert estimate("gpt-6.2-sol", 300_000, 1_000) == pytest.approx((300_000 * 4 + 1_000 * 15) / 1e6)
    assert estimate("gpt-not-listed", 10, 10) is None


# --- choosing it ----------------------------------------------------------------------------------


def test_an_openai_key_alone_never_makes_openai_the_engine(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", KEY)
    keys = KeyStore(None, seal=MemorySeal())
    assert status(keys)["engine"] == "scripted"
    offered = {o["id"]: o for o in options(keys)}["openai_api"]
    assert offered["readiness"] == "ready" and "reason" not in offered
    assert offered["capabilities"] == ["tools", "streaming", "usage"]
    assert (offered["provider"], offered["billing"], offered["hosts"]) == (
        "OpenAI",
        "own_key",
        ["api.openai.com"],
    )


def test_chosen_without_a_key_it_stops_and_asks() -> None:
    keys = KeyStore(None, seal=MemorySeal())
    keys.save("sk-ant-other", "anthropic")  # the Claude API could run; it does not take the turn
    with pytest.raises(EngineError) as err:
        build_engine(keys, stored="openai_api")
    assert err.value.reason.startswith(
        "OpenAI API is chosen in Settings but cannot run here: there is no OpenAI key"
    )
    offered = {o["id"]: o for o in options(keys)}["openai_api"]
    assert offered["readiness"] == "no_key" and "OPENAI_API_KEY" in offered["reason"]


def test_chosen_with_a_key_it_builds_on_the_default_model(monkeypatch: pytest.MonkeyPatch) -> None:
    keys = KeyStore(None, seal=MemorySeal())
    keys.save(KEY, "openai")
    built = build_engine(keys, stored="openai_api")
    assert isinstance(built, OpenAiEngine) and built.model == "gpt-6.2-sol"
    assert build_engine(keys, stored="openai_api", model="gpt-6-luna").model == "gpt-6-luna"
    monkeypatch.setenv("ATHENA_MODEL", "gpt-6.3-astra")
    assert build_engine(keys, stored="openai_api").model == "gpt-6.3-astra"


@pytest.mark.parametrize("url", ["https://proxy.example.com/v1", "http://api.openai.com/v1"])
def test_an_address_off_its_manifest_is_refused(monkeypatch: pytest.MonkeyPatch, url: str) -> None:
    monkeypatch.setenv("OPENAI_BASE_URL", url)
    keys = KeyStore(None, seal=MemorySeal())
    keys.save(KEY, "openai")
    with pytest.raises(EngineError) as err:
        build_engine(keys, stored="openai_api")
    assert err.value.reason.startswith("OPENAI_BASE_URL ")
    assert {o["id"]: o for o in options(keys)}["openai_api"]["readiness"] == "refused"


def test_a_stand_in_on_this_computer_may_be_named(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_BASE_URL", "http://127.0.0.1:8899/v1")
    keys = KeyStore(None, seal=MemorySeal())
    keys.save(KEY, "openai")
    assert isinstance(build_engine(keys, stored="openai_api"), OpenAiEngine)


def test_local_only_refuses_it() -> None:
    keys = KeyStore(None, seal=MemorySeal())
    keys.save(KEY, "openai")
    with pytest.raises(EngineError) as err:
        build_engine(keys, stored="openai_api", local_only=True)
    assert (
        "Local-only is on, and OpenAI API sends your words off this computer (to OpenAI)" in err.value.reason
    )
    assert {o["id"]: o for o in options(keys, local_only=True)}["openai_api"]["readiness"] == "refused"


def test_a_turn_runs_on_openai_and_is_priced_as_an_estimate(client: TestClient, daemon: Daemon) -> None:
    sent: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        sent.append(req)
        return sse(*said("Hi from OpenAI", prompt=1000, completion=7))

    routes_turn.TRANSPORT = httpx.MockTransport(handler)
    client.post("/engine/key", json={"key": KEY, "provider": "openai"})
    view = client.post("/settings/engine", json={"engine": "openai_api"}).json()
    assert view["engine"] == "openai_api" and "blocked" not in view
    lines = [
        json.loads(x) for x in client.post("/run", json={"text": "hi", "space_id": ""}).text.splitlines()
    ]
    assert lines[0]["type"] == "start" and lines[0]["engine"] == "openai_api"
    assert any(e.get("delta") == "Hi from OpenAI" for e in lines)
    assert sent and all(r.url.host == "api.openai.com" for r in sent)
    row = daemon.ledger.page(10)["rows"][0]
    assert row["engine"] == "openai_api" and row["model"] == "gpt-6.2-sol"
    assert row["cost_estimated"] is True and row["cost_usd"] == pytest.approx((1000 * 2 + 7 * 10) / 1_000_000)
    assert KEY not in json.dumps(view)


def test_a_project_capped_month_holds_openai_calls(client: TestClient, daemon: Daemon) -> None:
    routes_turn.TRANSPORT = httpx.MockTransport(lambda _r: sse(*said("never")))
    client.post("/engine/key", json={"key": KEY, "provider": "openai"})
    space = client.post("/spaces", json={"name": "Relay"}).json()["id"]
    client.post(f"/spaces/{space}/engine", json={"engine": "openai_api"})
    client.post(f"/spaces/{space}/spend", json={"month_usd": 0.01})  # below one reply's bound (est.)
    lines = [
        json.loads(x) for x in client.post("/run", json={"text": "hi", "space_id": space}).text.splitlines()
    ]
    assert any(e.get("type") == "error" and "monthly limit" in e.get("reason", "") for e in lines)

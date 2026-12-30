"""What a call of the trial costs, and the most it can cost: the app's own prices, in whole millionths of a
dollar, never rounded down."""

from __future__ import annotations

import base64
import json
import math
import random
from typing import Any

import httpx
import pytest

from athena.engine import prices
from athena.engine.claude_api import API_VERSION, FREE_BEFORE_OUTPUT, MAX_TOKENS, ClaudeApiEngine
from athena_trial import allowed, meter, money, proxy
from athena_trial.money import MILLION, Used
from athena_trial.refusal import Refuse
from athena_trial.settings import Settings
from trial_kit import HAIKU, OPUS, SONNET, message, tool_results

NOW = Settings()


def read(body: dict[str, Any] | bytes) -> allowed.Asked:
    return allowed.read(body if isinstance(body, bytes) else json.dumps(body).encode(), NOW)


# -- prices --------------------------------------------------------------------------------------------


def test_the_prices_are_the_apps_own() -> None:
    assert set(money.PRICES) == {SONNET, OPUS, HAIKU}
    for model, price in money.PRICES.items():

        def row(rates: money.Rates) -> tuple[tuple[float, float], tuple[float, float]]:
            return (rates.fresh / MILLION, rates.output / MILLION), (
                rates.write / MILLION,
                rates.read / MILLION,
            )

        assert row(price.rates) == (prices.PRICES[model], prices.CACHE[model])
        if model in prices.LONG:
            assert price.long is not None and price.long_from == prices.LONG[model][0]
            assert row(price.long) == (prices.LONG[model][1], prices.LONG_CACHE[model])
        else:
            assert price.long is None


def test_a_cost_is_the_apps_estimate_rounded_up_to_a_millionth() -> None:
    dice = random.Random(1)
    for _ in range(500):
        model = dice.choice([SONNET, OPUS, HAIKU])
        used = Used(*(dice.randrange(60_000) for _ in range(4)))
        whole = used.fresh + used.read + used.write
        theirs = prices.estimate(model, whole, used.output, cache_read=used.read, cache_write=used.write)
        assert theirs is not None
        assert money.cost(model, used) == math.ceil(round(theirs * MILLION, 6))
    assert money.cost(HAIKU, Used(fresh=1)) == 1 and money.cost(HAIKU, Used()) == 0


def test_the_most_is_never_below_a_cost_it_bounds() -> None:
    dice = random.Random(2)
    for _ in range(2_000):
        model, writes = dice.choice([SONNET, OPUS, HAIKU]), dice.random() < 0.5
        bound = dice.randrange(1, 220_000)
        whole = dice.randrange(bound + 1)
        write = dice.randrange(whole + 1) if writes else 0
        read_ = dice.randrange(whole - write + 1)
        output = dice.randrange(16_001)
        most = money.most(model, bound, 16_000, writes=writes)
        assert money.cost(model, Used(whole - write - read_, output, read_, write)) <= most


def test_what_the_two_ways_to_anthropic_know_is_the_same() -> None:
    assert proxy.API_VERSION == API_VERSION and meter.FREE_BEFORE_OUTPUT == FREE_BEFORE_OUTPUT
    assert NOW.max_tokens == MAX_TOKENS


# -- the most the input can count ----------------------------------------------------------------------


def test_text_counts_at_most_one_token_for_a_byte() -> None:
    for words in ("hi", "Příliš žluťoučký kůň", "\u4f60\u597d" * 50, "\U0001f600" * 20, '\n\t"' * 30):
        assert read(message(words)).input_most >= len(words.encode()) + 286


def test_letters_that_grow_when_they_are_made_plain_are_counted_grown() -> None:
    one = "\ufdfa"  # three bytes, and eighteen letters when brought into its plain form
    raw = json.dumps(message(one * 100), ensure_ascii=False).encode()
    assert read(raw).input_most >= 100 * 33


def test_a_picture_counts_by_its_size_and_not_by_its_bytes() -> None:
    def picture(data: str) -> dict[str, Any]:
        return {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": data}}

    small = base64.b64encode(b"\x89PNG small on disk, and large to look at").decode()
    messages = [{"role": "user", "content": [picture(small)] * 3}]
    assert read(message() | {"messages": messages}).input_most >= 3 * 4_784
    large = base64.b64encode(b"\0" * 900_000).decode()
    one = read(message() | {"messages": [{"role": "user", "content": [picture(large)]}]})
    assert 4_784 <= one.input_most < 8_000
    # also inside a tool's result
    nested = tool_results("toolu_1")
    nested[-1]["content"][0]["content"] = [picture(small)] * 2
    assert read(message() | {"messages": nested}).input_most >= 2 * 4_784


def test_a_tool_counts_as_long_as_it_can_be_written_again() -> None:
    schema = {"type": "object", "properties": {"q": {"type": "string", "description": "ž" * 500}}}
    raw = json.dumps(message(tools=[{"name": "t", "input_schema": schema}]), ensure_ascii=False).encode()
    assert read(raw).input_most >= len(json.dumps(schema)) + 286
    long_number = b'{"n": [' + b",".join([b"1e15"] * 200) + b"]}"
    raw = json.dumps(message(tools=[{"name": "t", "input_schema": "HERE"}])).encode()
    assert read(raw.replace(b'"HERE"', long_number)).input_most >= 200 * 18


def test_what_is_to_be_cached_is_set_aside_at_the_dearer_rate() -> None:
    plain, marked = read(message()), read(message(cache_control={"type": "ephemeral", "ttl": "1h"}))
    assert not plain.writes and marked.writes
    assert money.most(SONNET, 1_000, 0, writes=True) == 2 * money.most(SONNET, 1_000, 0, writes=False)


# -- what is allowed -----------------------------------------------------------------------------------


def sent_by_the_app() -> list[bytes]:
    """What `ClaudeApiEngine` really sends: a turn, a tool loop with thinking sent back, a picture."""
    sent: list[bytes] = []
    blocks: list[dict[str, Any]] = [
        {"type": "thinking", "thinking": "", "signature": "c2lnbmVk"},
        {"type": "text", "text": "Let me look."},
        {
            "type": "tool_use",
            "id": "toolu_1",
            "name": "recall",
            "input": {"q": "ž"},
            "caller": {"type": "direct"},
        },
    ]

    def answer(request: httpx.Request) -> httpx.Response:
        sent.append(request.content)
        usage = {"input_tokens": 3, "output_tokens": 4}
        return httpx.Response(200, json={"content": blocks, "stop_reason": "tool_use", "usage": usage})

    engine = ClaudeApiEngine("k", model=SONNET, transport=httpx.MockTransport(answer))
    parameters = {"type": "object", "properties": {"q": {"type": "string"}}, "required": ["q"]}
    tools = [
        {"type": "function", "function": {"name": "recall", "description": "Look", "parameters": parameters}}
    ]
    turn: list[dict[str, Any]] = [
        {"role": "system", "content": "You are Athena."},
        {"role": "assistant", "content": "Hello again."},
        {"role": "user", "content": "what next?"},
    ]
    list(engine.complete(turn, tools))
    call = {"id": "toolu_1", "type": "function", "function": {"name": "recall", "arguments": '{"q": "ž"}'}}
    turn += [
        {"role": "assistant", "content": "Let me look.", "tool_calls": [call]},
        {"role": "tool", "tool_call_id": "toolu_1", "content": ""},
    ]
    list(engine.complete(turn, tools))
    list(engine.see(b"\x89PNG", "image/png", "You look at pictures.", "What is this?"))
    return sent


def test_everything_the_app_sends_is_allowed() -> None:
    turn, loop, picture = sent_by_the_app()
    assert b"signature" in loop and b"caller" in loop and b"base64" in picture
    assert [read(b).in_work for b in (turn, loop, picture)] == [False, True, False]
    assert read(loop).tool_ids == ("toolu_1",)
    assert all(read(b).stream and read(b).model == SONNET for b in (turn, loop, picture))


@pytest.mark.parametrize(
    "more",
    [
        {"system": [{"type": "text", "text": "x", "cache_control": {"type": "ephemeral"}}]},
        {"stream": False},
        {"thinking": {"type": "adaptive", "display": "summarized"}},
        {"output_config": {"effort": "high"}},
        {"tool_choice": {"type": "none"}},
        {"tool_choice": {"type": "auto", "disable_parallel_tool_use": True}},
        {"max_tokens": 16_000},
        {
            "tools": [
                {
                    "type": "custom",
                    "name": "t",
                    "description": "d",
                    "input_schema": {"type": "object"},
                    "strict": True,
                    "eager_input_streaming": True,
                    "cache_control": {"type": "ephemeral", "ttl": "1h"},
                }
            ]
        },
    ],
)
def test_what_else_is_on_the_list_is_allowed(more: dict[str, Any]) -> None:
    read(message(**more))


def of_user(*blocks: Any) -> dict[str, Any]:
    return {"messages": [{"role": "user", "content": list(blocks)}]}


@pytest.mark.parametrize(
    "more",
    [
        {"model": "claude-fable-5-2"},
        {"model": "claude-sonnet-5-5"},
        {"model": ["claude-sonnet-5-6"]},
        {"max_tokens": 16_001},
        {"max_tokens": 0},
        {"max_tokens": True},
        {"max_tokens": 5.0},
        {"max_tokens": None},
        {"stream": 1},
        {"tools": [{"type": "web_search_20260318", "name": "web_search"}]},
        {"tools": [{"type": "code_execution_20260521", "name": "code_execution"}]},
        {"tools": [{"type": "mcp_toolset", "mcp_server_name": "x"}]},
        {"tools": [{"name": "t", "input_schema": {}, "allowed_callers": ["code_execution_20260120"]}]},
        {"mcp_servers": []},
        {"container": "c"},
        {"betas": []},
        {"speed": "fast"},
        {"service_tier": "auto"},
        {"metadata": {"user_id": "x"}},
        {"inference_geo": "us"},
        {"fallbacks": "default"},
        {"thread": {}},
        {"context_management": {}},
        {"temperature": 1},
        {"stop_sequences": ["x"]},
        {"something_new": 1},
        {"tool_choice": {"type": "any"}},
        {"tool_choice": {"type": "tool", "name": "t"}},
        {"thinking": {"type": "enabled", "budget_tokens": 1024}},
        {"output_config": {"effort": "high", "task_budget": {"type": "tokens", "total": 20_000}}},
        {"output_config": {"format": {"type": "json_schema"}}},
        {"cache_control": {"type": "persistent"}},
        {"messages": []},
        {"messages": [{"role": "system", "content": "x"}]},
        of_user({"type": "image", "source": {"type": "url", "url": "https://example.com/x.png"}}),
        of_user({"type": "image", "source": {"type": "file", "file_id": "file_1"}}),
        of_user(
            {"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": ""}}
        ),
        of_user({"type": "text", "text": "x", "something_new": 1}),
        of_user({"type": "server_tool_use", "id": "x", "name": "web_search", "input": {}}),
        of_user({"type": "tool_use", "id": "x", "name": "t", "input": {}}),
        of_user("x"),
        of_user({"type": ["text"], "text": "x"}),
    ],
)
def test_what_is_not_on_the_list_is_refused(more: dict[str, Any]) -> None:
    with pytest.raises(Refuse) as refused:
        read({**message(), **more})
    assert refused.value.code == "not_allowed"


PLAIN = json.dumps(message()).encode()


@pytest.mark.parametrize(
    "body",
    [
        b"",
        b"[]",
        b"null",
        b"{",
        b"\xff\xfe",
        PLAIN.decode().encode("utf-16"),
        # two readers could take a different one of the two
        PLAIN[:-1] + b', "model": "claude-opus-5-6"}',
        PLAIN.replace(b"1000", b"NaN"),
        PLAIN.replace(b'"hi"', b'"\\ud800"'),
        b'{"a":' * 100_000,
        b"[" * 5_000 + b"]" * 5_000,
        b" " * NOW.body_bytes + PLAIN,
    ],
    ids=lambda body: body[:12].hex(),
)
def test_what_two_readers_could_read_differently_is_refused(body: bytes) -> None:
    with pytest.raises(Refuse) as refused:
        read(body)
    assert refused.value.code == "not_allowed"


def test_a_model_without_a_price_is_not_allowed_whatever_the_settings_say() -> None:
    from athena_trial import settings

    with pytest.raises(settings.SettingsWrong):
        settings.of({"models": ["claude-fable-5-2"]})
    only = settings.of({"models": [HAIKU]})
    with pytest.raises(Refuse):
        allowed.read(PLAIN, only)

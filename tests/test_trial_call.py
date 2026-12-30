"""One call through the trial's gateway: what goes on, what it costs in every case that can go wrong, and
which account it runs in (docs/concepts/trial/README.md, "Cases to test before anything is given out")."""

from __future__ import annotations

import json
import threading
import time as real_time
from collections.abc import Iterator
from typing import Any

import anyio
import httpx
import pytest
import uvicorn

from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.engine.claude_api import ClaudeApiEngine
from athena_trial import accounts, allowed, balance, gate, money, settings
from athena_trial import grants as granting
from athena_trial.money import Used
from athena_trial.settings import Settings
from athena_trial.standin import block, delta, end, sse, start
from trial_kit import (
    OPUS,
    SONNET,
    Anthropic,
    Computer,
    Lines,
    World,
    ask,
    called,
    error,
    every_line,
    forever,
    message,
    raises,
    said,
    streamed,
    tool_results,
    trial,
)

GIFT, MARGIN = 5_000_000, 350_000


def most(body: dict[str, Any]) -> int:
    """What is set aside for a call."""
    return allowed.read(json.dumps(body).encode(), Settings()).cost_most


def cost(fresh: int, output: int, model: str = SONNET) -> int:
    return money.cost(model, Used(fresh, output))


# -- what goes on ----------------------------------------------------------------------------------------


@trial
async def test_an_answer_goes_on_byte_by_byte_and_costs_what_it_says() -> None:
    world = World()
    ann = await world.person()
    whole = said("Hello ž", input_tokens=1_200, output_tokens=300)
    cut = [whole[i : i + 37] for i in range(0, len(whole), 37)]  # cut anywhere, in the middle of a letter too
    world.anthropic.next = [streamed(*cut)]
    raw = json.dumps(message("a question")).encode()
    reply = await ann.say(raw)
    assert reply.status == 200 and reply.pieces == cut and reply.whole
    assert reply.headers["content-type"] == "text/event-stream" and reply.headers["request-id"] == "req_1"
    assert "anthropic-organization-id" not in reply.headers
    assert world.spent() == cost(1_200, 300) and world.held() == 0
    [call] = world.calls()
    assert (call["how"], call["cost"], call["fresh"], call["output"]) == (
        "answered",
        cost(1_200, 300),
        1_200,
        300,
    )
    asked = world.anthropic.asked[0]
    assert asked.content == raw and str(asked.url) == "https://api.anthropic.com/v1/messages"
    world.check()


@trial
async def test_only_our_own_headers_go_to_anthropic() -> None:
    world = World()
    ann = await world.person()
    raw = json.dumps(message()).encode()
    more = {
        "x-api-key": "theirs",
        "anthropic-beta": "fast-mode-2026-02-01",
        "anthropic-user-profile-id": "uprof_other",
        "cookie": "a=b",
    }
    headers = ann.headers("POST", "/v1/messages", raw) | more
    await ask(world.app, "POST", "/v1/messages", headers, raw)
    names = set(world.anthropic.asked[0].headers) - {
        "host",
        "content-length",
        "connection",
        "accept",
        "user-agent",
    }
    assert names == {
        "x-api-key",
        "anthropic-version",
        "content-type",
        "accept-encoding",
        "anthropic-user-profile-id",
    }
    sent = world.anthropic.asked[0].headers
    assert sent["x-api-key"] == "sk-ant-aaa-0123" and sent["anthropic-version"] == "2026-10-21"
    assert sent["anthropic-user-profile-id"] == "uprof_1"


@trial
async def test_an_answer_that_is_not_streamed_is_counted_too() -> None:
    world = World()
    ann = await world.person()

    async def answer(_request: httpx.Request) -> httpx.Response:
        usage = {"input_tokens": 50, "output_tokens": 20, "cache_read_input_tokens": 1_000}
        return httpx.Response(200, json={"content": [{"type": "text", "text": "Hi"}], "usage": usage})

    world.anthropic.next = [answer]
    reply = await ann.say(message() | {"stream": False})
    assert reply.json()["content"][0]["text"] == "Hi"
    assert world.spent() == money.cost(SONNET, Used(50, 20, read=1_000))


@trial
async def test_the_new_balance_is_there_before_the_last_words_are() -> None:
    world = World()
    ann = await world.person()
    seen: list[int] = []

    async def look() -> None:
        seen.append(world.held())

    whole = said()
    head, last = whole[: whole.index(b"event: message_stop")], whole[whole.index(b"event: message_stop") :]
    world.anthropic.next = [streamed(head, look, last, look)]
    await ann.say()
    assert seen[0] > 0 and seen[1] == 0


@trial
async def test_the_figures_that_count_are_the_last_ones() -> None:
    """They are cumulative; the start's count of the output is a placeholder."""
    world = World()
    ann = await world.person()
    final = {"input_tokens": 700, "output_tokens": 90, "cache_creation_input_tokens": 40}
    events = [start(SONNET, 500), {**end()[0], "usage": final}, end()[1]]
    world.anthropic.next = [streamed(*map(sse, events))]
    await ann.say()
    assert world.spent() == money.cost(SONNET, Used(700, 90, write=40))


# -- what is left ----------------------------------------------------------------------------------------


@trial
async def test_twenty_calls_at_once_on_the_last_dollar_never_pass_the_ceiling() -> None:
    world = World(at_once=50)
    ann = await world.person()
    world.entry()["grants"][0]["spent"] = GIFT - 1_000_000
    go = anyio.Event()
    body = message(max_tokens=16_000)
    each = most(body)
    world.anthropic.always = streamed(go.wait, said(output_tokens=16_000, input_tokens=100))
    replies: list[Any] = []

    async def one() -> None:
        replies.append(await ann.say(body))

    async with anyio.create_task_group() as tasks:
        for _ in range(20):
            tasks.start_soon(one)
        while len(replies) + len(world.anthropic.asked) < 20:
            await anyio.sleep(0.01)
        assert world.spent() + world.held() <= GIFT + MARGIN
        running = len(world.anthropic.asked)
        # the margin carries the last call past the end; it begins none when all is set aside
        assert running == 1_000_000 // each + 1 and running * each <= 1_000_000 + MARGIN
        go.set()
    assert sorted({r.code for r in replies}) == ["", "busy"]
    assert sum(r.status == 200 for r in replies) == running
    assert world.spent() <= GIFT + MARGIN and world.held() == 0
    world.check()


@trial
async def test_a_used_up_package_says_so_and_one_too_small_for_this_call_too() -> None:
    world = World()
    ann = await world.person()
    grant = world.entry()["grants"][0]
    grant["spent"] = GIFT - 1
    large = message(model=OPUS, max_tokens=16_000, system="x" * 9_000)
    reply = await ann.say(large)
    assert (reply.status, reply.code) == (403, "too_little_left") and most(large) > MARGIN
    assert reply.json()["error"]["plan_offered"] is False
    assert (await ann.say()).status == 200  # a small one still fits, and its cost may pass the package
    reply = await ann.say()
    assert (reply.status, reply.code) == (403, "used_up") and grant is not world.entry()
    assert reply.headers["x-should-retry"] == "false"
    assert len(world.anthropic.asked) == 1


@trial
async def test_a_package_ends_thirty_days_after_its_first_use() -> None:
    world = World()
    ann = await world.person()
    assert "until" not in (await ann.standing())["grants"][0]
    world.time += 90 * 86_400
    await ann.say()
    assert (await ann.standing())["grants"][0]["until"] == "2027-04-29T12:00:00Z"
    world.time += 30 * 86_400 - 1
    assert (await ann.say()).status == 200
    world.time += 1
    assert (await ann.say()).code == "used_up"
    standing = await ann.standing()
    assert standing["left_micro"] == 0 and standing["grants"] == []


@trial
async def test_four_calls_at_once_and_sixty_in_ten_minutes() -> None:
    world = World()
    ann = await world.person()
    go = anyio.Event()
    world.anthropic.next = [streamed(go.wait, said())] * 4
    async with anyio.create_task_group() as tasks:
        for _ in range(4):
            tasks.start_soon(ann.say)
        while len(world.anthropic.asked) < 4:
            await anyio.sleep(0.01)
        reply = await ann.say()
        assert (reply.status, reply.code) == (429, "busy") and "x-should-retry" not in reply.headers
        go.set()
    for _ in range(56):
        world.time += 1
        assert (await ann.say()).status == 200
    reply = await ann.say()
    assert reply.code == "busy" and 540 < int(reply.headers["retry-after"]) <= 600
    world.time += int(reply.headers["retry-after"])
    assert (await ann.say()).status == 200


@trial
async def test_everybody_together_has_a_limit_a_day() -> None:
    body = message()
    world = World(day_micro=most(body) + cost(10, 7))
    ann, bob = await world.person(), await world.person("bob@example.com", 2)
    assert (await ann.say(body)).status == 200 and (await bob.say(body)).status == 200
    reply = await ann.say(body)
    assert (reply.status, reply.code) == (503, "paused") and reply.headers["retry-after"] == str(12 * 3_600)
    world.time += 12 * 3_600
    assert (await ann.say(body)).status == 200


@trial
async def test_the_switch_holds_from_the_next_call_on() -> None:
    world = World()
    ann = await world.person()
    world.owner("pause")
    assert (await ann.say()).code == "paused" and world.anthropic.asked == []
    assert (await ann.standing())["paused"] is True
    world.owner("resume")
    assert (await ann.say()).status == 200


@trial
async def test_a_change_of_the_settings_holds_from_the_next_call_on() -> None:
    world = World()
    ann = await world.person()
    world.owner("settings max_tokens=500")
    assert (await ann.say(message(max_tokens=501))).code == "not_allowed"
    world.owner("settings models=claude-haiku-5-5")
    assert (await ann.say(message(max_tokens=500))).code == "not_allowed"
    world.store.run(lambda tx: tx.put("settings", "now", {"gift_micro": "a lot"}))
    assert (await ann.say(message(max_tokens=500))).code == "paused"  # settings that do not fit serve nobody
    assert world.anthropic.asked == []


@trial
async def test_of_a_gift_and_a_month_the_one_that_ends_first_is_used_first() -> None:
    world = World()
    world.owner("add bought --secret key-b --credit 50 --kind paid")
    ann = await world.person()
    grants, now = world.entry()["grants"], int(world.time)
    grants[0] |= {"until": now + 20 * 86_400, "spent": GIFT - 100}
    grants.append(granting.new("month", "month-1", 10_000_000, now + 30 * 86_400))
    grants.append(granting.new("month", "month-0", 10_000_000, now - 1))  # one that is over pays nothing
    world.anthropic.always = streamed(said(input_tokens=1_000, output_tokens=100))
    await ann.say()
    paid = {g["id"]: g["spent"] for g in world.entry()["grants"]}
    assert paid == {"gift": GIFT, "month-1": cost(1_000, 100) - 100, "month-0": 0}
    assert [g["kind"] for g in (await ann.standing())["grants"]] == ["gift", "month"]
    world.entry()["grants"][0]["until"] = now + 40 * 86_400
    assert [g["kind"] for g in (await ann.standing())["grants"]] == ["month", "gift"]


@trial
async def test_a_month_that_ends_while_an_answer_runs_still_pays_for_it() -> None:
    world = World()
    ann = await world.person()
    await ann.say()
    until, spent = world.entry()["grants"][0]["until"], world.spent()
    world.time = until - 1

    async def over() -> None:
        world.time = until + 10

    world.anthropic.next = [streamed(BEGUN, over, *map(sse, end(output_tokens=50)))]
    assert (await ann.say()).status == 200
    assert world.spent() - spent == cost(1_000, 50) and world.held() == 0
    assert world.calls()[-1]["how"] == "answered" and (await ann.say()).code == "used_up"
    world.check()


# -- counted near the end --------------------------------------------------------------------------------

LONG = message("x" * 200_000)  # 200,000 tokens at the most, and in truth far fewer


def left(world: World, micro: int) -> None:
    world.entry()["grants"][0]["spent"] = GIFT - micro


@trial
async def test_near_the_end_a_call_is_counted_before_it_is_refused() -> None:
    world = World()
    ann = await world.person()
    await ann.say()
    assert world.anthropic.counted == []
    left(world, 50_000)
    world.anthropic.count = 30_000
    held: list[int] = []

    async def look() -> None:
        held.append(world.held())

    world.anthropic.next = [streamed(look, said(input_tokens=30_000, output_tokens=7))]
    thinking = {"type": "adaptive"}
    body = LONG | {
        "thinking": thinking,
        "system": "ž",
        "messages": [*LONG["messages"], *tool_results("toolu_x")],
    }
    assert most(body) > 50_000 + MARGIN
    assert (await ann.say(body)).status == 200
    [asked] = world.anthropic.counted
    assert json.loads(asked.content) == {k: v for k, v in body.items() if k not in ("max_tokens", "stream")}
    assert asked.headers["x-api-key"] == "sk-ant-aaa-0123"
    assert asked.headers["anthropic-user-profile-id"] == "uprof_1"
    # what was counted, two in a hundred more, and the longest answer
    assert held == [money.most(SONNET, 30_600, 1_000, writes=False)]
    assert world.spent() == GIFT - 50_000 + cost(30_000, 7)
    world.check()


@trial
async def test_a_small_count_gets_at_least_two_hundred_tokens_more() -> None:
    world = World(margin_micro=0)
    ann = await world.person()
    left(world, money.most(SONNET, 1_200, 1_000, writes=False))
    world.anthropic.count = 1_000
    assert (await ann.say(LONG)).status == 200
    left(world, money.most(SONNET, 1_200, 1_000, writes=False) - 1)
    assert (await ann.say(LONG)).code == "too_little_left"


@trial
async def test_a_call_that_fits_is_never_counted() -> None:
    world = World()
    ann = await world.person()
    world.anthropic.count = 1
    left(world, most(LONG) - MARGIN)
    assert (await ann.say(LONG)).status == 200
    assert world.anthropic.counted == []


@pytest.mark.parametrize(
    "answer",
    [
        error(500),
        error(400),
        raises(httpx.ReadTimeout("slow")),
        streamed(b"{}"),
        streamed(b'{"input_tokens": -1}'),
    ],
    ids=["broken", "refused", "slow", "no count", "below nothing"],
)
def test_without_a_count_the_call_is_refused_as_before(answer: Any) -> None:
    @trial
    async def case() -> None:
        world = World()
        ann = await world.person()
        left(world, 50_000)
        world.anthropic.count = answer
        reply = await ann.say(LONG)
        assert (reply.status, reply.code) == (403, "too_little_left") and len(world.anthropic.counted) == 1
        assert world.anthropic.asked == [] and world.held() == 0

    case()


@trial
async def test_what_does_not_fit_counted_either_is_refused_and_a_hopeless_call_is_not_counted() -> None:
    world = World()
    ann = await world.person()
    left(world, 50_000)
    world.anthropic.count = 199_000
    assert (await ann.say(LONG | {"max_tokens": 5_000})).code == "too_little_left"
    assert len(world.anthropic.counted) == 1
    left(world, 1)
    assert (
        await ann.say(message(model=OPUS, max_tokens=16_000, system="x" * 9_000))
    ).code == "too_little_left"
    assert len(world.anthropic.counted) == 2
    world.owner("settings margin_micro=$0.30")  # now the answer alone is more than what is left
    assert (await ann.say(message(model=OPUS, max_tokens=16_000))).code == "too_little_left"
    assert len(world.anthropic.counted) == 2


@trial
async def test_a_count_that_was_too_low_never_takes_a_person_past_the_ceiling() -> None:
    world = World()
    ann = await world.person()
    left(world, 50_000)
    world.anthropic.count = 180_000
    body = LONG | {"max_tokens": 1_000}
    real = said(input_tokens=250_000, output_tokens=1_000)
    world.anthropic.next = [streamed(real)]
    assert (await ann.say(body)).status == 200
    assert world.spent() == GIFT + MARGIN and world.held() == 0
    assert world.account()["days"]["2026-12-30"]["spent"] == cost(250_000, 1_000)  # our books have the truth
    world.check()


# -- what breaks -----------------------------------------------------------------------------------------

BEGUN = sse(start(SONNET, 1_000)) + sse(block(0, {"type": "text", "text": ""}))
WORDS = sse(delta(0, {"type": "text_delta", "text": "x" * 300}))


@trial
async def test_the_app_goes_away_in_the_middle_and_what_had_come_is_counted() -> None:
    world = World()
    ann = await world.person()
    closed = anyio.Event()

    async def answer(request: httpx.Request) -> httpx.Response:
        response = await streamed(BEGUN, WORDS, forever)(request)
        inner = response.stream.aclose  # type: ignore[union-attr]

        async def aclose() -> None:
            closed.set()
            await inner()

        response.stream.aclose = aclose  # type: ignore[union-attr,method-assign]
        return response

    world.anthropic.next = [answer]
    await ann.say(leave_after=2)
    assert closed.is_set()  # the call to Anthropic ended with it
    assert world.spent() == cost(1_000, 100) and world.held() == 0
    assert world.calls()[0]["how"] == "cut"
    world.check()


@trial
async def test_thinking_that_nobody_sees_is_counted_by_its_time_when_the_app_goes_away() -> None:
    world = World()
    ann = await world.person()

    async def think() -> None:
        world.ticks += 5

    thinking = sse(start(SONNET, 1_000)) + sse(
        block(0, {"type": "thinking", "thinking": "", "signature": ""})
    )
    world.anthropic.next = [streamed(thinking, think, sse({"type": "ping"}), forever)]
    await ann.say(message(max_tokens=16_000), leave_after=2)
    assert world.spent() == cost(1_000, 5 * 80)


@trial
async def test_the_app_goes_away_before_the_first_figure_and_the_most_of_the_input_is_counted() -> None:
    world = World()
    ann = await world.person()
    leave = anyio.Event()

    async def think() -> None:
        world.ticks += 2
        leave.set()
        await forever()

    world.anthropic.next = [streamed(think)]
    body = message(max_tokens=16_000)
    await ann.say(body, leave=leave)
    asked = allowed.read(json.dumps(body).encode(), Settings())
    assert world.spent() == cost(asked.input_most, 160) < asked.cost_most


@trial
async def test_the_app_goes_away_before_anything_was_sent_and_nothing_is_charged() -> None:
    world = World()
    ann = await world.person()
    leave = anyio.Event()

    async def slow(_request: httpx.Request) -> httpx.Response:
        leave.set()
        await forever()
        raise AssertionError

    world.anthropic.profile = slow
    await ann.say(leave=leave)
    assert world.anthropic.asked == [] and world.spent() == 0 and world.held() == 0


@trial
async def test_the_app_goes_away_after_the_last_figures_and_they_count() -> None:
    world = World()
    ann = await world.person()
    world.anthropic.next = [streamed(BEGUN + WORDS + sse(end(output_tokens=77)[0]), forever)]
    await ann.say(leave_after=1)
    assert world.spent() == cost(1_000, 77)


@pytest.mark.parametrize("status", [400, 404, 413, 429, 500, 529])
def test_an_error_instead_of_an_answer_costs_nothing_and_goes_on_as_it_is(status: int) -> None:
    @trial
    async def case() -> None:
        world = World()
        ann = await world.person()
        world.anthropic.next = [error(status, "some_error", "as Anthropic says it")]
        reply = await ann.say()
        assert reply.status == status and reply.json()["error"]["message"] == "as Anthropic says it"
        assert (
            world.spent() == 0 and world.held() == 0 and accounts.state(world.account(), world.time) == "open"
        )
        assert (await ann.say()).status == 200
        world.check()

    case()


@trial
async def test_anthropic_cannot_be_reached_and_nothing_is_charged() -> None:
    world = World()
    ann = await world.person()
    world.anthropic.next = [raises(httpx.ConnectError("no")), raises(httpx.ConnectTimeout("no"))]
    assert (await ann.say()).code == "busy" and (await ann.say()).code == "busy"
    assert world.spent() == 0 and world.held() == 0


@trial
async def test_a_stream_that_is_an_error_from_the_start_costs_nothing() -> None:
    world = World()
    ann = await world.person()
    broken = sse({"type": "error", "error": {"type": "overloaded_error", "message": "Overloaded"}})
    world.anthropic.next = [streamed(broken)]
    assert (await ann.say()).body == broken
    assert world.spent() == 0 and world.held() == 0


@trial
async def test_an_error_in_the_middle_costs_what_had_come() -> None:
    world = World()
    ann = await world.person()
    broken = sse({"type": "error", "error": {"type": "overloaded_error", "message": "Overloaded"}})
    world.anthropic.next = [streamed(BEGUN, WORDS, broken)]
    assert (await ann.say()).pieces == [BEGUN, WORDS, broken]
    assert world.spent() == cost(1_000, 100)


@pytest.mark.parametrize(
    "answer",
    [
        streamed(BEGUN, WORDS),
        streamed(BEGUN, WORDS, httpx.ReadError("cut")),
        streamed(b""),
        streamed(b"data: not what Anthropic writes\n\n"),
        streamed(BEGUN.replace(b"1000", b"-5"), *map(sse, end())),
        raises(httpx.ReadTimeout("silent")),
        raises(httpx.RemoteProtocolError("gone")),
    ],
    ids=["ends early", "breaks", "empty", "nonsense", "below nothing", "silent", "gone"],
)
def test_figures_that_never_come_cost_all_that_was_set_aside(answer: Any) -> None:
    @trial
    async def case() -> None:
        world = World()
        ann = await world.person()
        world.anthropic.next = [answer]
        await ann.say()
        assert world.spent() == most(message()) and world.held() == 0
        assert world.calls()[0]["how"] == "lost"
        world.check()

    case()


@trial
async def test_a_refusal_costs_what_anthropic_bills_for_it() -> None:
    world = World()
    ann = await world.person()

    def refused(category: str | None, *before: bytes) -> Any:
        details = {"stop_details": {"type": "refusal", "category": category}}
        return streamed(sse(start(SONNET, 1_000)), *before, *map(sse, end("refusal", 1, **details)))

    for answer, costs in (
        (refused("cyber"), 0),
        (refused(None), 0),
        (refused("bio"), cost(1_000, 1)),
        (refused("a new one"), cost(1_000, 1)),
        (refused("cyber", sse(block(0, {"type": "text", "text": ""})), WORDS), cost(1_000, 1)),
    ):
        before = world.spent()
        world.anthropic.next = [answer]
        assert (await ann.say()).status == 200
        assert world.spent() - before == costs


@trial
async def test_a_call_that_takes_too_long_is_ended_before_its_hold_is() -> None:
    world = World()
    world.store.run(lambda tx: tx.put("settings", "now", {}))
    ann = await world.person()
    known = Settings()
    assert known.call_s + 30 <= known.hold_s
    object.__setattr__(known, "call_s", 0.05)  # seconds of a test, not a value the owner could set
    world.anthropic.next = [streamed(BEGUN, WORDS, forever)]
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(settings, "read", lambda _tx: known)
        reply = await ann.say()
    assert reply.whole and reply.pieces == [BEGUN, WORDS]
    assert world.spent() == cost(1_000, 100)


@trial
async def test_a_gateway_that_stops_between_hold_and_cost_leaves_the_hold_spent() -> None:
    world = World()
    ann = await world.person()
    body = message()
    with pytest.MonkeyPatch.context() as patch:

        def dies(*_: Any) -> None:
            raise OSError("the store is gone")

        patch.setattr("athena_trial.proxy.SETTLE_WAITS", (0.0,))
        patch.setattr(balance, "settle", dies)
        await ann.say(body)
    assert world.held() == most(body) and world.spent() == 0
    world.time += 899
    assert (await ann.standing())["grants"][0]["spent_micro"] == 0
    world.time += 1
    standing = await ann.standing()
    assert standing["grants"][0]["spent_micro"] == most(body) and standing["left_micro"] == GIFT - most(body)
    world.check()


@trial
async def test_the_store_cannot_be_read_and_there_is_no_call() -> None:
    world = World()
    ann = await world.person()

    def gone(_work: Any) -> None:
        raise ConnectionError("no store")

    world.store.run = gone  # type: ignore[method-assign]
    reply = await ann.say()
    assert (reply.status, reply.code) == (503, "paused") and world.anthropic.asked == []


# -- the accounts ----------------------------------------------------------------------------------------

CREDIT = [
    error(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API."),
    error(400, "invalid_request_error", "You have reached your specified workspace API usage limits."),
    error(402, "billing_error", "Payment"),
    error(429, "rate_limit_error", "Spend", details={"error_code": "enforced_spend_limit_reached"}),
]


@pytest.mark.parametrize("answer", CREDIT, ids=["credit", "own limit", "billing", "spend limit"])
def test_an_account_without_credit_moves_its_people_but_no_piece_of_work(answer: Any) -> None:
    @trial
    async def case() -> None:
        world = World(accounts_=("a", "b"))
        ann = await world.person()
        assert world.entry()["gift_account"] == "a"
        world.anthropic.next = [streamed(called("toolu_1"))]
        await ann.say()
        spent = world.spent()

        work = message() | {"messages": tool_results("toolu_1")}
        world.anthropic.next = [answer]
        reply = await ann.say(work)
        assert (reply.status, reply.code) == (503, "paused") and b"credit" not in reply.body
        assert world.spent() == spent and world.held() == 0
        assert (await ann.say(work)).code == "paused"  # tried again, it still belongs to the dry account
        assert [r.headers["x-api-key"][:10] for r in world.anthropic.asked] == ["sk-ant-aaa"] * 2

        assert (await ann.say()).status == 200
        assert world.anthropic.asked[-1].headers["x-api-key"] == "sk-ant-bbb-0123"
        assert world.entry()["gift_account"] == "b"
        # and what was begun in `a` is not carried on in `b`, though its person is there now
        assert (await ann.say(work)).code == "paused"
        world.check()

    case()


@trial
async def test_a_piece_of_work_nobody_remembers_stays_with_its_person_too() -> None:
    world = World(accounts_=("a", "b"))
    ann = await world.person()
    world.store.run(lambda tx: accounts.dry(tx, "a", world.time))
    assert (await ann.say(message() | {"messages": tool_results("toolu_old")})).code == "paused"
    assert world.anthropic.asked == [] and world.entry()["gift_account"] == "a"
    assert (await ann.say()).status == 200 and world.entry()["gift_account"] == "b"


@trial
async def test_a_dry_account_opens_again_when_its_credit_renews() -> None:
    world = World()
    ann = await world.person()
    world.anthropic.next = [CREDIT[0]]
    assert (await ann.say()).code == "paused" and (await ann.say()).code == "paused"
    assert len(world.anthropic.asked) == 1
    world.time += 2 * 86_400  # the first of January
    assert (await ann.say()).status == 200


@pytest.mark.parametrize("status", [401, 403])
def test_nobody_of_a_stopped_account_is_served_anywhere(status: int) -> None:
    @trial
    async def case() -> None:
        world = World(accounts_=("a", "b"))
        ann, bob = await world.person(), await world.person("bob@example.com", 2)
        assert world.entry("bob@example.com")["gift_account"] == "b"
        await ann.say()
        world.anthropic.next = [error(status, "permission_error", "This organization has been disabled.")]
        reply = await ann.say()
        assert (reply.status, reply.code) == (503, "paused") and b"organization" not in reply.body
        assert accounts.state(world.account("a"), world.time) == "stopped"
        asked = len(world.anthropic.asked)
        for body in (message(), message() | {"messages": tool_results("toolu_9")}):
            world.time += 40 * 86_400  # nor in another month
            assert (await ann.say(body)).code in ("paused", "used_up")
        assert len(world.anthropic.asked) == asked and world.entry()["gift_account"] == "a"
        assert (await ann.standing())["paused"] is True
        assert (await bob.say()).status == 200 and (await bob.standing())["paused"] is False
        with pytest.raises(Exception, match="stopped already"):
            world.owner("stop-account a")
        world.owner("start-account a")
        assert (await ann.standing())["paused"] is False

    case()


@trial
async def test_a_stopped_account_bars_a_person_from_a_paid_one_too() -> None:
    world = World()
    ann = await world.person()
    world.owner("add bought --secret key-b --credit 50 --kind paid")
    until = int(world.time) + 30 * 86_400
    world.entry()["grants"].append(granting.new("month", "month-1", 10_000_000, until))
    assert (await ann.say()).status == 200
    assert world.anthropic.asked[-1].headers["x-api-key"] == "sk-ant-bbb-0123"
    world.owner("stop-account a")
    assert (await ann.say()).code == "paused" and len(world.anthropic.asked) == 1


@trial
async def test_a_key_that_was_just_replaced_does_not_stop_its_account() -> None:
    world = World()
    ann = await world.person()

    async def replaced(request: httpx.Request) -> httpx.Response:
        world.secrets._env = {**world.secrets._env, "key-a": "sk-ant-new-0123"}
        return await error(401, "authentication_error")(request)

    world.anthropic.next = [replaced]
    assert (await ann.say()).code == "paused"
    assert (await ann.say()).status == 200
    assert world.anthropic.asked[-1].headers["x-api-key"] == "sk-ant-new-0123"


@trial
async def test_anthropic_restricts_one_person_and_the_account_goes_on() -> None:
    world = World()
    ann, bob = await world.person(), await world.person("bob@example.com", 2)
    world.anthropic.next = [error(403, "permission_error")]
    world.anthropic.enforcement = "banned"
    reply = await ann.say()
    assert (reply.status, reply.code) == (403, "stopped") and (await ann.say()).code == "stopped"
    assert accounts.state(world.account(), world.time) == "open" and (await bob.say()).status == 200
    assert (await ann.standing())["state"] == "stopped"


@trial
async def test_a_person_has_one_profile_in_an_account_under_a_random_number() -> None:
    world = World(accounts_=("a", "b"))
    ann = await world.person()
    for _ in range(3):
        await ann.say()
    [made] = world.anthropic.profiles
    details = json.loads(made.content)
    assert set(details) == {"external_user_details"} and set(details["external_user_details"]) == {
        "reference_id"
    }
    number = details["external_user_details"]["reference_id"]
    assert len(number) == 32 and world.id_of() not in number
    assert [r.headers["anthropic-user-profile-id"] for r in world.anthropic.asked] == ["uprof_1"] * 3
    world.anthropic.next = [CREDIT[0]]
    await ann.say()
    await ann.say()
    assert len(world.anthropic.profiles) == 2 and number.encode() not in world.anthropic.profiles[1].content


@trial
async def test_a_profile_that_cannot_be_made_blocks_no_call_and_is_not_tried_at_once_again() -> None:
    world = World()
    ann = await world.person()
    world.anthropic.profile = raises(httpx.ReadTimeout("slow"))
    for _ in range(3):
        assert (await ann.say()).status == 200
    assert len(world.anthropic.profiles) == 1
    assert "anthropic-user-profile-id" not in world.anthropic.asked[0].headers
    world.anthropic.profile = None
    world.time += 86_401
    await ann.say()
    assert world.anthropic.asked[-1].headers["anthropic-user-profile-id"] == "uprof_2"


# -- what is kept and what is logged ---------------------------------------------------------------------


@pytest.fixture
def lines() -> Iterator[Lines]:
    yield from every_line()


MARK = "zanzibar-marmalade"


def test_no_word_of_what_was_said_is_stored_or_logged(lines: Lines) -> None:
    @trial
    async def case() -> None:
        world = World()
        ann = await world.person()
        body = message(f"{MARK} asked", system=f"{MARK} system")
        answers: list[Any] = [
            streamed(said(f"{MARK} answered")),
            streamed(called(MARK)),
            streamed(BEGUN, sse(delta(0, {"type": "text_delta", "text": MARK}))),
            streamed(sse({"type": MARK}), f"data: {MARK}\n\n".encode()),
            error(400, "invalid_request_error", f"{MARK} is wrong"),
            error(403, "permission_error", f"{MARK} is wrong"),
            raises(httpx.ReadError(MARK)),
            raises(httpx.ConnectError(MARK)),
            raises(RuntimeError(MARK)),
            raises(UnicodeDecodeError("utf-8", MARK.encode(), 0, 1, MARK)),
        ]
        for answer in answers:
            world.anthropic.next = [answer]
            await ann.say(body)
            world.owner("start-account a") if world.account().get("stopped") else None
        await ann.say(json.dumps(body).encode() + MARK.encode())
        await ann.say(message() | {MARK: 1})
        await ann.say(f'{{"{MARK}": '.encode() * 3)
        await ann.get("GET", f"/{MARK}")
        kept = json.dumps(world.store.docs)
        assert len(world.calls()) == len(answers)
        # the ids of tool calls are kept, so that a piece of work stays in its account; here the stand-in
        # named one with the marker, which shows that this test finds what is kept
        assert kept.count(MARK) == 1 and world.entry()["work"][0]["id"] == MARK

    case()
    ours = [line for line in lines.all if line.startswith("athena_trial")]
    assert len(ours) >= 10
    for secret in (MARK, "sk-ant", "ann@example.com", "Bearer"):
        assert not [line for line in lines.all if secret in line]


@trial
async def test_no_key_is_in_an_answer_or_in_the_store() -> None:
    world = World()
    ann = await world.person()
    world.anthropic.next = [error(401), raises(RuntimeError("sk-ant-aaa-0123"))]
    bodies = [(await ann.say()).body]
    world.owner("start-account a")
    bodies += [(await ann.say()).body, (await ann.get("GET", "/v1/pass")).body]
    everything = b"".join(bodies) + json.dumps(world.store.docs).encode()
    assert b"sk-ant" not in everything and ann.held.encode() not in everything


# -- the app's own engine through the gateway ------------------------------------------------------------


class Signs(httpx.BaseTransport):
    """What the app's trial engine will do: the pass in place of the key, and a signature on every call."""

    def __init__(self, computer: Computer) -> None:
        self.computer = computer
        self.wire = httpx.HTTPTransport()

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        body = request.read()
        request.headers.update(self.computer.headers("POST", request.url.path, body))
        return self.wire.handle_request(request)

    def close(self) -> None:
        self.wire.close()


def test_the_apps_own_engine_talks_through_the_gateway() -> None:
    """Over a real loopback connection, streamed: words, a tool call, the reply sent back with its
    thinking, the figures of use, and the end of the package in the engine's own terms."""
    world = World()
    ann: Computer = anyio.run(world.person)
    world.gate.http = httpx.AsyncClient(transport=world.anthropic)
    server = uvicorn.Server(
        uvicorn.Config(world.app, host="127.0.0.1", port=0, log_config=None, lifespan="off")
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    try:
        until = real_time.monotonic() + 10
        while not server.started and real_time.monotonic() < until:
            real_time.sleep(0.01)
        port = server.servers[0].sockets[0].getsockname()[1]
        engine = ClaudeApiEngine(
            "no key",
            model=SONNET,
            base_url=f"http://127.0.0.1:{port}",
            transport=Signs(ann),
            wait=lambda _s: None,
        )
        think = [
            block(0, {"type": "thinking", "thinking": "", "signature": ""}),
            delta(0, {"type": "signature_delta", "signature": "c2ln"}),
            {"type": "content_block_stop", "index": 0},
            block(1, {"type": "text", "text": ""}),
            delta(1, {"type": "text_delta", "text": "Let me look."}),
            {"type": "content_block_stop", "index": 1},
            block(
                2,
                {
                    "type": "tool_use",
                    "id": "toolu_1",
                    "name": "recall",
                    "input": {},
                    "caller": {"type": "direct"},
                },
            ),
            delta(2, {"type": "input_json_delta", "partial_json": '{"q": "tea"}'}),
            {"type": "content_block_stop", "index": 2},
        ]
        world.anthropic.next = [
            streamed(*map(sse, [start(SONNET, 40), *think, *end("tool_use", 21)])),
            streamed(said("You like tea.", input_tokens=90, output_tokens=8)),
        ]
        turn: list[dict[str, Any]] = [{"role": "system", "content": "s"}, {"role": "user", "content": "tea?"}]
        first = list(engine.complete(turn, [{"type": "function", "function": {"name": "recall"}}]))
        assert TextDelta("Let me look.") in first and ToolCall("toolu_1", "recall", {"q": "tea"}) in first
        call = {
            "id": "toolu_1",
            "type": "function",
            "function": {"name": "recall", "arguments": '{"q": "tea"}'},
        }
        turn += [
            {"role": "assistant", "content": "Let me look.", "tool_calls": [call]},
            {"role": "tool", "tool_call_id": "toolu_1", "content": "green"},
        ]
        second = list(engine.complete(turn, []))
        assert TextDelta("You like tea.") in second
        assert [(u.input_tokens, u.output_tokens) for u in second if isinstance(u, Usage)] == [(90, 8)]
        assert b'"signature":"c2ln"' in world.anthropic.asked[1].content
        assert world.spent() == cost(40, 21) + cost(90, 8) and world.held() == 0

        # Anthropic is busy once, and the engine's second try is a new, newly signed call
        world.anthropic.next = [error(529, "overloaded_error"), streamed(said("Now."))]
        assert TextDelta("Now.") in list(engine.complete(turn[:2], []))
        world.entry()["grants"][0]["spent"] = GIFT
        asked = len(world.anthropic.asked)
        with pytest.raises(EngineError):
            list(engine.complete(turn[:2], []))
        assert len(world.anthropic.asked) == asked
        engine.close()
    finally:
        server.should_exit = True
        thread.join(10)
    assert isinstance(world.anthropic, Anthropic) and gate.ANTHROPIC == "https://api.anthropic.com"

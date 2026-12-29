"""Pictures on the person's own OpenAI key (ADR 0192), against a server on this computer in OpenAI's
place. It was never tried on a real key: what the server answers is what OpenAI's documentation gives as an
example, word for word, read on 2026-12-28 at the addresses beside each."""

from __future__ import annotations

import base64
import json
import logging
import re
import threading
import time
import traceback
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest

from athena import pictures
from athena.app import Daemon
from athena.contracts import ROUTES
from athena.engine import openai_api, prices
from athena.engine.cli import CallLimits, Stop, call_limits
from athena.engine.manifest import MANIFESTS
from athena.pictures import openai
from athena.spend import CUT_OFF, UNANSWERED, Spend, month_of
from athena.store import Store
from athena.usage.params import BY_KEY, Params
from pictures_kit import TALL, WIDE, Answer, OpenAi, everything, standing_in

KEY = "sk-proj-made-up-7Qd2XwVb9LtR4nHs8KcY1mZe"  # made up, and looked for everywhere below

# https://developers.openai.com/api/reference/resources/images/methods/generate , "Generate image"
GENERATED = """{
  "created": 1713833628,
  "data": [
    {
      "b64_json": "..."
    }
  ],
  "usage": {
    "total_tokens": 100,
    "input_tokens": 50,
    "output_tokens": 50,
    "input_tokens_details": {
      "text_tokens": 10,
      "image_tokens": 40
    }
  }
}"""
# https://developers.openai.com/api/reference/resources/images/methods/edit , "200 - Example"
EDITED = """{
  "created": 0,
  "background": "transparent",
  "data": [
    {
      "b64_json": "b64_json",
      "encrypted_edit_state": "string",
      "revised_prompt": "revised_prompt",
      "url": "https://example.com"
    }
  ],
  "model": "string",
  "output_format": "png",
  "quality": "low",
  "safety_identifier": "safety_identifier",
  "size": "1024x1024",
  "svg_usage": {
    "input_tokens": 0,
    "model": "model",
    "output_tokens": 0,
    "reasoning_tokens": 0,
    "total_tokens": 0
  },
  "usage": {
    "input_tokens": 0,
    "input_tokens_details": {
      "image_tokens": 0,
      "text_tokens": 0
    },
    "output_tokens": 0,
    "total_tokens": 0,
    "output_tokens_details": {
      "image_tokens": 0,
      "text_tokens": 0
    }
  }
}"""
# https://developers.openai.com/api/docs/guides/image-generation , "Handling blocked requests"
BLOCKED = """{
  "error": {
    "type": "image_generation_user_error",
    "code": "moderation_blocked",
    "moderation_details": {
      "moderation_stage": "input",
      "categories": ["harassment"]
    }
  }
}"""
#: What the example's usage costs at the listed rates: 10 words' tokens, 40 of a picture, 50 drawn.
EXAMPLE_USD = (10 * 5 + 40 * 8 + 50 * 30) / 1_000_000


def drawn(example: str = GENERATED, picture: bytes = TALL) -> Answer:
    """The documented answer with a real picture where the example has none."""
    shown = json.loads(example)["data"][0]["b64_json"]
    real = base64.b64encode(picture).decode()
    return Answer(body=example.replace(f'"b64_json": "{shown}"', f'"b64_json": "{real}"', 1).encode())


def refused(status: int, code: str, **headers: str) -> Answer:
    """An error of the documentation's list (docs/guides/error-codes), its message repeating the key as
    OpenAI's for a wrong key repeats part of it."""
    error = {"message": f"Incorrect API key provided: {KEY}.", "type": "invalid_request_error", "code": code}
    sent = {name.replace("_", "-"): value for name, value in headers.items()}
    return Answer(status, json.dumps({"error": error}).encode(), sent)


@pytest.fixture
def server(monkeypatch: pytest.MonkeyPatch) -> Iterator[OpenAi]:
    with standing_in() as it:
        monkeypatch.setenv("OPENAI_BASE_URL", it.url)
        monkeypatch.setenv("OPENAI_API_KEY", KEY)
        monkeypatch.setattr(openai, "BACKOFF", (0.01, 0.01))
        it.answers = [drawn()]
        yield it


@pytest.fixture
def space(disk: Daemon) -> str:
    Params(disk.settings).set("pictures_generator", "openai")
    return str(disk.spaces.create({"name": "Her"})["id"])


def rows(disk: Daemon) -> list[Any]:
    return list(disk.ledger.page(20)["rows"])


def allow(disk: Daemon, usd: float) -> None:
    Params(disk.settings).set("pictures_openai_month_max", usd)


def why(disk: Daemon, space: str, **how: Any) -> pictures.CannotDraw:
    with pytest.raises(pictures.CannotDraw) as e:
        pictures.draw_one(disk, space, "her", shape="tall", **how)
    return e.value


def inner(e: pictures.CannotDraw) -> str:
    """The code of the reason a refusal gives."""
    reason = e.said.code["values"].get("why")
    return str(reason["code"]) if isinstance(reason, dict) else str(e.said.code["code"])


def nothing_held(disk: Daemon) -> bool:
    return disk.spend.holding_everywhere() == 0


ONE = openai.guess("high", len(openai.asked("her", False)), False).cost_usd or 0.0  # a tall one, "her"


# --- what is sent, what comes ----------------------------------------------------------------------------


def test_a_tall_picture_is_asked_for_and_booked_at_what_the_answer_says(
    disk: Daemon, space: str, server: OpenAi
) -> None:
    kept = pictures.draw_one(disk, space, "her", shape="tall", surface="design")
    [request] = server.asked
    assert request.path == "/v1/images/generations" and request.headers["authorization"] == f"Bearer {KEY}"
    asked = request.asked
    assert (asked["model"], asked["size"], asked["quality"], asked["n"]) == (
        "gpt-image-2.6-sunburst", "1024x1536", "high", 1,
    )  # fmt: skip
    assert asked["prompt"].startswith("her\n") and "no real person" in asked["prompt"]
    assert (kept["width"], kept["height"], kept["prompt"], kept["origin"]) == (4, 6, "her", "generated")
    [row] = rows(disk)
    assert (row["engine"], row["model"], row["tag"], row["surface"], row["ok"]) == (
        "openai_api", "gpt-image-2.6-sunburst", "picture", "design", True,
    )  # fmt: skip
    assert row["cost_usd"] == pytest.approx(EXAMPLE_USD) and row["cost_estimated"] is True
    assert (row["input_tokens"], row["output_tokens"]) == (50, 50) and nothing_held(disk)


def test_a_picture_begun_from_an_earlier_one_goes_along_as_a_form(
    disk: Daemon, space: str, server: OpenAi
) -> None:
    first = pictures.keep(disk, space, WIDE, {"alt": "Her", "origin": "generated", "prompt": "her"})
    assert first is not None
    pictures.draw_one(disk, space, "Eyes closed", shape="tall", like=first["src"].rsplit("/", 1)[1])
    [request] = server.asked
    assert request.path == "/v1/images/edits"
    assert request.headers["content-type"].startswith("multipart/form-data; boundary=")
    assert b'name="image[]"; filename="given.png"' in request.body and WIDE in request.body
    fields = dict(re.findall(rb'name="(\w+)"\r\n\r\n(.*?)\r\n--', request.body, re.DOTALL))
    assert fields[b"size"] == b"1024x1536" and fields[b"model"] == b"gpt-image-2.6-sunburst"
    assert b"the same face" in fields[b"prompt"] and fields[b"prompt"].endswith(b"different: Eyes closed")
    assert b"store" not in fields  # only an edit sent as JSON is kept by OpenAI


def test_an_answer_that_does_not_say_what_it_used_keeps_the_estimate(
    disk: Daemon, space: str, server: OpenAi
) -> None:
    """The second example of the documentation says nought of everything: unknown, never free."""
    silent = json.loads(GENERATED)
    del silent["usage"]
    for answer in (drawn(EDITED), drawn(json.dumps(silent, indent=2))):
        server.answers = [answer]
        pictures.draw_one(disk, space, "her", shape="tall")
        row = rows(disk)[0]
        assert row["cost_usd"] == pytest.approx(ONE) and row["cost_estimated"] and "output_tokens" not in row


@pytest.mark.parametrize("body", [GENERATED, EDITED, "{}", '{"data":[]}', '{"data":[{"b64_json":""}]}', "[]"])
def test_an_answer_without_a_picture_says_so_and_is_paid_for(
    disk: Daemon, space: str, server: OpenAi, body: str
) -> None:
    server.answers = [Answer(body=body.encode())]
    assert inner(why(disk, space)) == "pictures.openai.nothing"
    [row] = rows(disk)
    assert row["ok"] is False
    assert row["cost_usd"] == pytest.approx(EXAMPLE_USD if body == GENERATED else ONE)


# --- why nothing was drawn, and what that costs ----------------------------------------------------------


@pytest.mark.parametrize(
    ("answer", "code", "stands", "asked"),
    [
        (refused(401, "invalid_api_key"), "pictures.openai.key_refused", True, 1),
        (refused(403, "unsupported_country"), "pictures.openai.not_allowed", True, 1),
        (refused(429, "insufficient_quota"), "pictures.openai.no_credit", True, 1),
        (refused(429, "credit_balance_exhausted"), "pictures.openai.no_credit", True, 1),
        (refused(429, "project_spend_limit_exceeded"), "pictures.openai.no_credit", True, 1),
        (refused(404, "model_not_found"), "engines.no_model", False, 1),
        (refused(400, "invalid_value"), "pictures.openai.not_taken", False, 1),
        (Answer(400, BLOCKED.encode()), "pictures.openai.turned_down", False, 1),
        (refused(429, "slow_down", Retry_After="0"), "pictures.openai.busy", False, 3),
        (refused(429, "slow_down", Retry_After="3600"), "pictures.openai.busy", False, 1),
        (refused(503, "server_is_overloaded", x_should_retry="false"), "pictures.openai.busy", False, 1),
        (refused(500, "server_error"), "pictures.openai.busy", False, 3),
    ],
    ids=lambda v: v if isinstance(v, str) else None,
)
def test_what_openai_turned_away_is_said_in_plain_words_and_costs_nothing(
    disk: Daemon, space: str, server: OpenAi, answer: Answer, code: str, stands: bool, asked: int
) -> None:
    server.answers = [answer]
    said = why(disk, space)
    assert (inner(said), said.stands, len(server.asked)) == (code, stands, asked)
    assert "Incorrect" not in str(said) and KEY not in str(said)
    [row] = rows(disk)
    assert row["ok"] is False and "cost_usd" not in row and nothing_held(disk)


@pytest.mark.parametrize("stage", ["output", "unknown", None])
def test_what_may_have_been_drawn_before_it_was_stopped_is_counted(
    disk: Daemon, space: str, server: OpenAi, stage: str | None
) -> None:
    body = json.loads(BLOCKED)
    if stage is None:
        del body["error"]["moderation_details"]
    else:
        body["error"]["moderation_details"]["moderation_stage"] = stage
    server.answers = [Answer(400, json.dumps(body).encode())]
    assert inner(why(disk, space)) == "pictures.openai.turned_down"
    assert rows(disk)[0]["cost_usd"] == pytest.approx(ONE)


def test_a_busy_moment_is_waited_out_as_one_call(disk: Daemon, space: str, server: OpenAi) -> None:
    server.answers = [refused(503, "server_is_overloaded"), drawn()]
    pictures.draw_one(disk, space, "her", shape="tall")
    [row] = rows(disk)
    assert len(server.asked) == 2 and row["ok"] and row["cost_usd"] == pytest.approx(EXAMPLE_USD)


def test_a_connection_that_breaks_may_have_been_paid_for_and_one_never_made_was_not(
    disk: Daemon, space: str, server: OpenAi, monkeypatch: pytest.MonkeyPatch
) -> None:
    server.answers = [Answer(body=drawn().body, breaks=True)]
    assert inner(why(disk, space)) == "pictures.openai.broke"
    assert rows(disk)[0]["cost_usd"] == pytest.approx(ONE)
    monkeypatch.setenv("OPENAI_BASE_URL", "http://127.0.0.1:9/v1")
    assert inner(why(disk, space)) == "pictures.openai.unreachable"
    assert "cost_usd" not in rows(disk)[0]


def test_a_redirect_is_not_followed(disk: Daemon, space: str, server: OpenAi) -> None:
    server.answers = [Answer(307, headers={"Location": "https://elsewhere.example/v1"})]
    assert "does not follow it" in str(why(disk, space)) and len(server.asked) == 1


def test_a_stop_ends_the_wait_keeps_no_picture_and_counts_what_was_asked_for(
    disk: Daemon, space: str, server: OpenAi
) -> None:
    stop, pressed, over = Stop(), [], threading.Event()

    def press() -> None:
        pressed.append(time.monotonic())
        stop.set()
        over.wait(5)

    server.answers = [Answer(body=drawn().body, first=press)]
    with call_limits(CallLimits(cancel=stop)):
        said = why(disk, space)
    took = time.monotonic() - pressed[0]
    over.set()
    assert said.stopped and took < 2 and nothing_held(disk)
    assert rows(disk)[0]["cost_usd"] == pytest.approx(ONE)  # OpenAI draws on, and may well bill it
    assert everything(pictures.kept.kept_at(disk, space) or Path("none")) == []
    with call_limits(CallLimits(cancel=stop)):  # pressed before: nothing is asked for, nothing booked
        assert why(disk, space).stopped
    assert len(server.asked) == 1 and len(rows(disk)) == 1


# --- the limits ------------------------------------------------------------------------------------------


def test_the_months_limit_for_pictures_refuses_before_anything_is_asked_for(
    disk: Daemon, space: str, server: OpenAi
) -> None:
    allow(disk, EXAMPLE_USD + ONE)
    pictures.draw_one(disk, space, "her", shape="tall")  # what it used takes the place of what it held
    pictures.draw_one(disk, space, "her", shape="tall")
    said = why(disk, space)
    assert said.said.code["code"] == "pictures.openai.limit" and said.stands
    assert re.search(r"could cost up to \$0\.0\d \(est\.\) and pass the \$0\.0\d a month", str(said))
    assert len(server.asked) == 2 and len(rows(disk)) == 2 and nothing_held(disk)


def test_one_being_drawn_counts_against_the_months_limit_before_it_is_paid(
    disk: Daemon, space: str, server: OpenAi
) -> None:
    allow(disk, 1.5 * ONE)
    beside: list[str] = []

    def another() -> None:
        beside.append(str(why(disk, space).said.code["code"]))

    server.answers = [Answer(body=drawn().body, first=another), drawn()]
    pictures.draw_one(disk, space, "her", shape="tall")
    assert beside == ["pictures.openai.limit"] and len(server.asked) == 1


def test_the_limit_counts_pictures_alone_in_every_project_and_in_erased_ones(
    disk: Daemon, space: str, server: OpenAi
) -> None:
    def spent(engine: Any, model: str) -> None:
        disk.ledger.record(
            surface="turn", space_id=space, engine=engine, model=model, latency_ms=1, ok=True, input_tokens=1,
            output_tokens=1, cost_usd=0.5, cost_estimated=True, tag="picture",
        )  # fmt: skip

    allow(disk, 0.5)
    spent("openai_api", "gpt-6.2-sol")  # words on the same key
    pictures.draw_one(disk, space, "her", shape="tall")
    spent("openai_api", openai.MODEL)
    disk.spaces.erase(space)
    other = str(disk.spaces.create({"name": "Another"})["id"])
    assert why(disk, other).said.code["code"] == "pictures.openai.limit"


def test_a_limit_of_nothing_is_never(disk: Daemon, space: str, server: OpenAi) -> None:
    allow(disk, 0)
    none = pictures.why_none(disk)
    assert none is not None and none.code["code"] == "pictures.openai.never"
    assert why(disk, space).said.code["code"] == "pictures.openai.never" and server.asked == []


@pytest.mark.parametrize("cap", ["month_usd", "turn_usd", "every"])
def test_the_limits_a_person_set_hold_for_pictures_too(
    disk: Daemon, space: str, server: OpenAi, cap: str
) -> None:
    if cap == "every":
        disk.spend.set_global({"month_usd": 0.05})
    else:
        disk.spend.set_caps(space, {cap: 0.05})
    said = why(disk, space)
    assert "This picture would cost up to $0.05 (est.) and pass" in str(said) and server.asked == []
    assert rows(disk) == [] and nothing_held(disk)


def test_a_round_is_held_whole_before_its_first_picture_or_refused_whole(
    disk: Daemon, space: str, server: OpenAi
) -> None:
    three = [pictures.Ask("her", shape="tall") for _ in range(3)]
    allow(disk, round(3 * ONE - 0.001, 6))
    with pytest.raises(pictures.CannotDraw) as e:
        list(pictures.draw_many(disk, space, three))
    assert e.value.said.code["code"] == "pictures.openai.limit"
    assert server.asked == [] and rows(disk) == [] and nothing_held(disk)

    allow(disk, round(3 * ONE + 0.001, 6))
    Params(disk.settings).set("pictures_at_once", 1)
    held: list[float] = []
    server.answers = [
        Answer(body=drawn(picture=pictures.png(4, 6, bytes([k, 0, 0]), "her")).body,
               first=lambda: held.append(disk.spend.holding_everywhere()))
        for k in range(3)
    ]  # fmt: skip
    came = [got for _, got in pictures.draw_many(disk, space, three)]
    assert not [c for c in came if isinstance(c, pictures.CannotDraw)]
    assert held == pytest.approx([3 * ONE, 2 * ONE, ONE])  # each settled as it came
    assert nothing_held(disk) and sum(r["cost_usd"] for r in rows(disk)) == pytest.approx(3 * EXAMPLE_USD)


def test_a_round_stopped_in_the_middle_releases_what_was_never_asked_for(
    disk: Daemon, space: str, server: OpenAi
) -> None:
    stop = Stop()
    Params(disk.settings).set("pictures_at_once", 1)
    server.answers = [Answer(body=drawn().body, first=stop.set)]
    with call_limits(CallLimits(cancel=stop)):
        asks = [pictures.Ask("her", shape="tall") for _ in range(4)]
        came = [got for _, got in pictures.draw_many(disk, space, asks)]
    assert len(came) == 4 and len(server.asked) == 1 == len(rows(disk)) and nothing_held(disk)


@pytest.mark.parametrize("asked_for", [True, False])
def test_a_crash_between_hold_and_settle_counts_what_had_been_asked_for(
    disk: Daemon, space: str, server: OpenAi, asked_for: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The app goes away while OpenAI draws: the next start finds the hold, and books it once."""
    assert disk.data_dir is not None
    file = next(disk.data_dir.glob("*.db"))
    found: list[int] = []

    def next_start() -> None:
        again = Store(file)
        found.append(Spend(again).recover())
        again.close()

    if asked_for:
        server.answers = [Answer(body=drawn().body, first=next_start)]
    else:
        request = openai.OpenAiPictures.request

        def before(self: Any, *how: Any) -> Any:
            next_start()
            return request(self, *how)

        monkeypatch.setattr(openai.OpenAiPictures, "request", before)
    pictures.draw_one(disk, space, "her", shape="tall")
    [row] = rows(disk)
    assert found == [1] and row["ok"] is False and nothing_held(disk)
    if asked_for:
        assert row["error"] == CUT_OFF and row["cost_usd"] == pytest.approx(ONE) and row["tag"] == "picture"
    else:
        assert row["error"] == UNANSWERED and "cost_usd" not in row


# --- the price told before -------------------------------------------------------------------------------


def test_the_price_of_a_round_is_never_less_than_what_is_held_for_it(
    disk: Daemon, space: str, server: OpenAi
) -> None:
    assert pictures.price_of(disk, 4, shape="tall") == 0.24
    assert pictures.price_of(disk, 4, shape="tall", like="pic_1") == 0.5
    assert pictures.price_of(disk, 0) is None
    longest = len(openai.asked("x" * pictures.PROMPT_MAX_MAKING, True))
    assert 4 * (openai.guess("high", longest, True).cost_usd or 9) <= 0.5
    Params(disk.settings).set("pictures_openai_quality", "medium")
    cheaper = pictures.price_of(disk, 4)
    assert cheaper is not None and cheaper < 0.24
    for name in ("codex", "none"):
        Params(disk.settings).set("pictures_generator", name)
        assert pictures.price_of(disk, 4) is None


def test_every_quality_and_the_model_have_a_price() -> None:
    assert BY_KEY["pictures_openai_quality"].choices == tuple(openai.TOKENS)
    assert set(openai.SIZES) == {"wide", "tall"} and openai.MODEL in prices.PICTURES
    assert prices.picture("gpt-image-unlisted", 1, 1, 1) is None
    # OpenAI's own table (docs/guides/image-generation, "Calculating costs"): high at this size is $0.04116
    assert prices.picture(openai.MODEL, 0, 0, openai.TOKENS["high"]) == pytest.approx(0.04116)


# --- who may draw ----------------------------------------------------------------------------------------


def test_without_a_key_it_says_so_and_where_to_add_one(
    disk: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    none = pictures.why_none(disk)
    assert none is not None and none.code["code"] == "pictures.generate.no_key"
    assert "Add one in Settings" in none.text
    assert why(disk, space).stands and pictures.generate(disk, space, "a cake", n=2) == []
    monkeypatch.setenv("OPENAI_API_KEY", KEY)
    assert pictures.why_none(disk) is None
    disk.settings.set_local_only(True)
    none = pictures.why_none(disk)
    assert none is not None and none.code["code"] == "pictures.generate.local_only"


@pytest.mark.parametrize("address", ["https://api.openai.com.evil.example/v1", "http://api.openai.com/v1"])
def test_the_key_goes_only_where_the_manifest_says(
    disk: Daemon, space: str, monkeypatch: pytest.MonkeyPatch, address: str
) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", KEY)
    monkeypatch.setenv("OPENAI_BASE_URL", address)
    said = why(disk, space)
    assert "OPENAI_BASE_URL" in str(said) and rows(disk) == []
    assert MANIFESTS["openai_api"].hosts == ("api.openai.com",)
    assert openai_api.DEFAULT_BASE_URL.startswith("https://api.openai.com/")


def test_an_answer_somebody_waits_for_asks_no_picture_of_it(disk: Daemon, space: str, server: OpenAi) -> None:
    assert pictures.why_none(disk) is None and pictures.generate(disk, space, "a cake", n=3) == []
    assert server.asked == []


# --- the key ---------------------------------------------------------------------------------------------


def test_the_key_is_in_no_log_no_error_no_file_and_no_answer(
    disk: Daemon,
    space: str,
    server: OpenAi,
    caplog: pytest.LogCaptureFixture,
    capfd: pytest.CaptureFixture[str],
    client_of: Callable[[Daemon], Any],
) -> None:
    """Every way a drawing ends, with everything logged; then the made-up key is looked for in all of it."""
    caplog.set_level(logging.DEBUG)
    for name in ("httpx", "httpcore"):
        caplog.set_level(logging.DEBUG, logger=name)
    told: list[str] = []
    ways = [
        drawn(), Answer(body=GENERATED.encode()), Answer(body=b"no json"), Answer(400, BLOCKED.encode()),
        Answer(body=drawn().body, breaks=True), Answer(307, headers={"Location": "https://x.example/v1"}),
        refused(401, "invalid_api_key"), refused(403, KEY), refused(400, KEY), refused(400, "invalid_value"),
        refused(429, "slow_down", Retry_After="3600"),
    ]  # fmt: skip
    for answer in ways:
        server.answers = [answer]
        try:
            told.append(json.dumps(pictures.draw_one(disk, space, "her", shape="tall")))
        except pictures.CannotDraw as e:
            told += [str(e), json.dumps(e.said.code), *traceback.format_exception(e)]
    assert all(r.headers["authorization"].endswith(KEY) for r in server.asked) and len(server.asked) == 11
    engine = openai.connect(disk, "high")
    told += [repr(engine), repr(engine._client().headers), json.dumps(rows(disk))]
    api = client_of(disk)
    for name in ("ledger", "usage", "usage_settings"):
        if name in ROUTES:
            told.append(api.get(ROUTES[name]).text)
    told += [caplog.text, *capfd.readouterr()]
    assert "Generated image" not in caplog.text and "POST" in caplog.text  # something was logged at all
    part = KEY[-20:]
    assert not [t[:200] for t in told if part in t]
    disk.store.checkpoint()
    assert disk.data_dir is not None
    forms = [part.encode(), part.encode("utf-16-le"), base64.b64encode(KEY.encode())[8:-4]]
    files = [p for p in disk.data_dir.rglob("*") if p.is_file()]
    assert files and not [p.name for p in files if any(f in p.read_bytes() for f in forms)]


@pytest.fixture
def client_of() -> Callable[[Daemon], Any]:
    from starlette.testclient import TestClient

    from athena.server import create_app

    return lambda d: TestClient(create_app(d, token="t"), headers={"Authorization": "Bearer t"})


def test_the_month_is_asked_of_the_clock(disk: Daemon) -> None:
    from athena import clock

    assert disk.spend.on_own("openai_api", (openai.MODEL,), month_of(clock.now())) == 0

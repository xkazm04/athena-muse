"""ADR 0229: a picture by Leonardo on the person's own key, against a server on this computer that says what
its documentation says Leonardo answers (docs.leonardo.ai, read 2026-12-31). No request leaves the
computer."""

from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import pictures
from athena.app import Daemon
from athena.engine.cli import CallLimits, call_limits
from athena.keys import KeyStore
from athena.pictures import leonardo
from athena.server import create_app
from athena.usage.params import Params
from pictures_kit import TALL, WIDE, Answer, OpenAi, standing_in

KEY = "0b6f6c1e-very-secret-leonardo"
ORDER = "8b0fdb2e-1b2c-4c4e-9d1e-0f6a3f6d2a11"


@pytest.fixture
def disk_client(disk: Daemon) -> TestClient:
    return TestClient(create_app(disk, token="t"), headers={"Authorization": "Bearer t"})


def ordered(amount: Any = "0.0216", unit: str = "DOLLARS") -> Answer:
    cost = {"amount": amount, "unit": unit}
    return Answer(body=json.dumps({"generate": {"generationId": ORDER, "cost": cost}}).encode())


def state(status: str, *urls: str) -> Answer:
    images = [{"id": "x", "nsfw": False, "url": url} for url in urls]
    found = {"id": ORDER, "status": status, "generated_images": images}
    return Answer(body=json.dumps({"generations_by_pk": found}).encode())


def refused(status: int, code: str, message: str = "", *, over_http: int | None = None) -> Answer:
    """As their pages show a refusal: a list of errors, also with status 200."""
    error = {"message": f"{message} {KEY}", "extensions": {"code": code, "statusCode": status}}
    return Answer(over_http or 200, json.dumps([error]).encode())


@pytest.fixture
def server(monkeypatch: pytest.MonkeyPatch) -> Iterator[OpenAi]:
    with standing_in() as it:
        base = it.url.removesuffix("/v1")
        monkeypatch.setattr(leonardo, "BASE", base)
        monkeypatch.setattr(leonardo, "POLL_S", 0.01)
        monkeypatch.setenv("LEONARDO_API_KEY", KEY)
        it.answers = [ordered(), state("PENDING"), state("COMPLETE", f"{base}/a.png"), Answer(body=TALL)]
        yield it


@pytest.fixture
def space(disk: Daemon) -> str:
    Params(disk.settings).set("pictures_generator", "leonardo")
    return str(disk.spaces.create({"name": "Her"})["id"])


def draw(daemon: Daemon, space: str, **how: Any) -> Any:
    return pictures.draw_one(daemon, space, "a quiet harbour", shape="tall", **how)


def why(daemon: Daemon, space: str, **how: Any) -> pictures.CannotDraw:
    with pytest.raises(pictures.CannotDraw) as e:
        draw(daemon, space, **how)
    assert KEY not in e.value.said.text and KEY not in str(e.value.said.code)
    return e.value


def inner(e: pictures.CannotDraw) -> str:
    code: dict[str, Any] = dict(e.said.code)
    held = code.get("values", {}).get("why")
    return str(held["code"] if isinstance(held, dict) else code["code"])


def rows(daemon: Daemon) -> list[dict[str, Any]]:
    return [dict(r) for r in daemon.store.query("SELECT * FROM ledger ORDER BY id")]


def test_a_picture_is_ordered_waited_for_and_fetched_without_the_key(
    disk: Daemon, server: OpenAi, space: str
) -> None:
    ref = draw(disk, space)
    assert (ref["width"], ref["height"], ref["origin"]) == (4, 6, "generated")
    order, *asked, fetched = server.asked
    assert order.path == "/api/rest/v2/generations" and order.headers["authorization"] == f"Bearer {KEY}"
    said = order.asked
    assert (said["model"], said["public"]) == ("lucid-origin", False)
    given = said["parameters"]
    assert given["prompt"].startswith("a quiet harbour\n") and given["prompt_enhance"] == "OFF"
    assert (given["width"], given["height"], given["quantity"], given["mode"]) == (1024, 1536, 1, "FAST")
    assert [r.path for r in asked] == [f"/api/rest/v1/generations/{ORDER}"] * 2
    assert fetched.path == "/a.png" and "authorization" not in fetched.headers
    [row] = rows(disk)
    assert (row["engine"], row["model"], row["tag"]) == ("leonardo", "lucid-origin", "picture")
    assert row["cost_usd"] == 0.0216 and not row["cost_estimated"]


def test_the_words_never_pass_what_leonardo_takes(disk: Daemon, server: OpenAi, space: str) -> None:
    pictures.draw_one(disk, space, "x" * 3_000, prompt_max=4_000)
    prompt = server.asked[0].asked["parameters"]["prompt"]
    assert len(prompt) <= leonardo.WORDS_MAX and prompt.endswith("product.")


@pytest.mark.parametrize(
    ("answer", "code", "stands"),
    [
        (refused(401, "access-denied", over_http=401), "key_refused", True),
        (refused(403, "forbidden", "content moderation filter"), "turned_down", False),
        (refused(403, "forbidden"), "not_allowed", True),
        (refused(400, "unexpected", "not enough api tokens"), "no_credit", True),
        (refused(400, "validation-failed"), "not_taken", False),
        (refused(429, "throttled"), "busy", False),
        (Answer(503, b"<html>"), "busy", False),
        (Answer(body=b'{"generate": null}'), "nothing", False),
    ],
)
def test_each_refusal_has_words_of_ours(
    disk: Daemon, server: OpenAi, space: str, answer: Answer, code: str, stands: bool
) -> None:
    server.answers = [answer]
    e = why(disk, space)
    assert (inner(e), e.stands) == (f"pictures.leonardo.{code}", stands)
    assert not any(r["cost_usd"] for r in rows(disk))
    assert len(server.asked) == (3 if code == "busy" and answer.status == 200 else 1)


def test_one_that_failed_is_paid_back_and_one_that_never_comes_is_not(
    disk: Daemon, server: OpenAi, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    server.answers = [ordered(), state("FAILED")]
    assert inner(why(disk, space)) == "pictures.leonardo.failed"
    assert rows(disk)[-1]["cost_usd"] == 0
    monkeypatch.setattr(leonardo, "WAIT_MAX_S", 0.05)
    server.answers = [ordered(), state("PENDING")]
    assert inner(why(disk, space)) == "pictures.leonardo.slow"
    assert rows(disk)[-1]["cost_usd"] == 0.0216


def test_a_stop_ends_the_wait_and_what_was_ordered_is_booked(
    disk: Daemon, server: OpenAi, space: str
) -> None:
    stop, pending = threading.Event(), state("PENDING")
    pending.first = stop.set
    server.answers = [ordered(), pending]
    with call_limits(CallLimits(60, stop)):
        assert why(disk, space).stopped
    assert rows(disk)[-1]["cost_usd"] == 0.0216


@pytest.mark.parametrize(
    "url",
    [
        "https://cdn.leonardo.ai.example.com/a.png",
        "http://cdn.leonardo.ai/a.png",
        "https://cdn.leonardo.ai:8443/a.png",
        "https://me@cdn.leonardo.ai/a.png",
        "https://127.0.0.1/a.png",
        "http://localhost:4000/a.png",
        "file:///c:/a.png",
        "not an address",
    ],
)
def test_a_picture_is_fetched_from_its_one_host_only(url: str) -> None:
    assert leonardo.BASE == "https://cloud.leonardo.ai" and not leonardo._may_fetch(url)
    assert leonardo._may_fetch("https://cdn.leonardo.ai/users/u/generations/g/a.jpg?x=1")


def test_no_redirect_is_followed(disk: Daemon, server: OpenAi, space: str) -> None:
    away = Answer(302, headers={"Location": f"{server.url}/elsewhere"})
    server.answers = [away]
    assert "redirect" in why(disk, space).said.text and len(server.asked) == 1
    server.answers = [ordered(), away]
    assert "redirect" in why(disk, space).said.text and len(server.asked) == 3
    base = server.url.removesuffix("/v1")
    server.answers = [ordered(), state("COMPLETE", f"{base}/a.png"), away]
    assert inner(why(disk, space)) == "pictures.leonardo.nothing" and len(server.asked) == 6


def test_credits_have_no_price_here(disk: Daemon, server: OpenAi, space: str) -> None:
    server.answers[0] = ordered("14", "CREDITS")
    draw(disk, space)
    assert rows(disk)[-1]["cost_usd"] is None
    assert leonardo.read_cost({"amount": "14", "unit": "CREDITS"}) == leonardo.Cost(credits=14.0)
    for odd in (None, {}, {"amount": "nan", "unit": "DOLLARS"}, {"amount": "-1", "unit": "DOLLARS"}):
        assert leonardo.read_cost(odd) == leonardo.Cost()


def test_a_limit_nobody_can_hold_a_price_against_keeps_it_from_drawing(
    disk: Daemon, server: OpenAi, space: str
) -> None:
    disk.spend.set_caps(space, {"month_usd": 5.0})
    assert "does not know" in why(disk, space).said.text and server.asked == []


def test_the_month_stops_the_next_one(disk: Daemon, server: OpenAi, space: str) -> None:
    Params(disk.settings).set("pictures_leonardo_month_max", 0.02)
    draw(disk, space)
    asked = len(server.asked)
    e = why(disk, space)
    assert e.said.code["code"] == "pictures.leonardo.limit" and e.stands and len(server.asked) == asked
    Params(disk.settings).set("pictures_leonardo_month_max", 0)
    assert why(disk, space).said.code["code"] == "pictures.leonardo.never"


def test_it_says_what_is_missing_and_changes_no_picture(
    disk: Daemon, server: OpenAi, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    kept = draw(disk, space)
    asked = len(server.asked)
    assert inner(why(disk, space, like=kept["src"].rsplit("/", 1)[1])) == "pictures.leonardo.no_change"
    told = pictures.why_none(disk, changes=True)
    assert told is not None and told.code["code"] == "pictures.leonardo.no_change"
    assert pictures.why_none(disk) is None and pictures.price_of(disk, 4) is None
    monkeypatch.delenv("LEONARDO_API_KEY")
    assert why(disk, space).said.code["code"] == "pictures.leonardo.no_key"
    KeyStore(disk.data_dir).save(KEY, "leonardo")
    assert pictures.why_none(disk) is None
    disk.settings.set_local_only(True)
    assert why(disk, space).said.code["code"] == "pictures.leonardo.local_only"
    assert len(server.asked) == asked


def test_it_is_never_an_engine_to_think_with(client: TestClient) -> None:
    said = client.post("/settings/engine", json={"engine": "leonardo"})
    assert said.status_code >= 400 and "draws pictures" in said.json()["reason"]
    assert all(o["id"] != "leonardo" for o in client.get("/settings").json()["engines"])


# --- the picture of herself --------------------------------------------------------------------------------


def test_she_draws_herself_with_nothing_of_the_persons_in_it(
    disk: Daemon, disk_client: TestClient, server: OpenAi
) -> None:
    assert disk_client.get("/meeting/drawing").json()["by"] == "none"
    assert disk_client.post("/meeting/drawing").status_code >= 400 and server.asked == []
    Params(disk.settings).set("pictures_generator", "leonardo")
    assert disk_client.get("/meeting/drawing").json() == {"by": "leonardo"}  # no price is known before
    assert disk_client.get("/meeting/picture").status_code == 404
    disk_client.post("/settings/person", json={"name": "Somebody"})
    said = disk_client.post("/meeting/drawing")
    assert said.status_code == 200, said.text
    got = said.json()
    assert (got["engine"], got["usd"], got["usd_estimated"]) == ("leonardo", 0.0216, False)
    assert got["simulated"] is False and got["mime"] == "image/png"
    assert "Athena" in server.asked[0].asked["parameters"]["prompt"]
    assert b"Somebody" not in server.asked[0].body
    shown = disk_client.get("/meeting/picture")
    assert shown.content == TALL and shown.headers["content-type"] == "image/png"
    base = server.url.removesuffix("/v1")
    server.answers = [ordered("9", "CREDITS"), state("COMPLETE", f"{base}/b.png"), Answer(body=WIDE)]
    assert disk_client.post("/meeting/drawing").json()["credits"] == 9
    assert disk_client.get("/meeting/picture").content == WIDE
    [first, _] = rows(disk)
    assert (first["space_id"], first["surface"], first["tag"]) == ("", "probe", "picture")


def test_the_price_on_an_openai_key_is_said_before(
    disk: Daemon, disk_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", "sk-openai-test")
    Params(disk.settings).set("pictures_generator", "openai")
    said = disk_client.get("/meeting/drawing").json()
    assert said["by"] == "openai" and 0.04 < said["usd"] < 0.1

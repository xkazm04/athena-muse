"""ADR NEXT-wpb: an installed copy asks the release page whether a newer Athena is out. The page here is a
transport of the test's own; the real network is never asked."""

from __future__ import annotations

import asyncio
import gzip
import json
import threading
from collections.abc import Callable, Iterator
from datetime import timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena import clock, turn, updates
from athena.app import Daemon
from athena.contracts import VERSION
from athena.engine import ToolCall
from athena.usage import part
from settings_kit import heard
from taint_kit import live, signing, waiting

__all__ = ["signing"]

PAGE = "https://github.com/xkazm04/athena-muse/releases/tag/"
HOUR = 3600.0


def release(tag: str, **more: Any) -> dict[str, Any]:
    return {"tag_name": tag, "draft": False, "prerelease": False, "html_url": PAGE + tag, **more}


class ReleasePage:
    """The release page as a transport: what it answers next, and what it was asked."""

    def __init__(self) -> None:
        self.asked: list[httpx.Request] = []
        self.answer: Callable[[], httpx.Response] = lambda: self.reply([])

    def reply(self, body: Any, status: int = 200, **headers: str) -> httpx.Response:
        raw = body if isinstance(body, bytes) else json.dumps(body).encode()
        return httpx.Response(status, headers=headers, stream=httpx.ByteStream(raw))

    def lists(self, *found: Any) -> None:
        self.answer = lambda: self.reply(list(found))

    def says(self, body: Any, status: int = 200, **headers: str) -> None:
        self.answer = lambda: self.reply(body, status, **headers)

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.asked.append(request)
        return self.answer()


class Clock:
    def __init__(self) -> None:
        self.at = clock.now()

    def __call__(self) -> Any:
        return self.at

    def on(self, seconds: float) -> str:
        self.at += timedelta(seconds=seconds)
        return clock.iso(self.at)


@pytest.fixture
def page(monkeypatch: pytest.MonkeyPatch) -> ReleasePage:
    """An installed copy, and the page it asks."""
    page = ReleasePage()
    monkeypatch.setenv("ATHENA_PACKAGED", "1")
    monkeypatch.setattr(updates, "TRANSPORT", httpx.MockTransport(page))
    return page


@pytest.fixture
def time(monkeypatch: pytest.MonkeyPatch) -> Clock:
    held = Clock()
    monkeypatch.setattr(clock, "now", held)
    return held


# --- what is asked ----------------------------------------------------------------------------------------


def test_the_question_names_nobody(client: TestClient, page: ReleasePage) -> None:
    client.post("/updates/check")
    [asked] = page.asked
    assert (asked.method, str(asked.url)) == (
        "GET",
        "https://api.github.com/repos/xkazm04/athena-muse/releases?per_page=30",
    )
    assert asked.headers["user-agent"].startswith("AthenaAssistant/1.0")
    assert set(asked.headers) == {"host", "accept", "accept-encoding", "connection", "user-agent"}


# --- what is answered -------------------------------------------------------------------------------------


def test_before_the_first_look_nothing_is_known_and_reading_asks_nobody(
    client: TestClient, page: ReleasePage
) -> None:
    assert client.get("/updates").json() == {"version": VERSION, "state": "unread"}
    assert page.asked == []


def test_a_newer_release_is_named_with_its_own_page(
    client: TestClient, page: ReleasePage, time: Clock
) -> None:
    page.lists(release("v0.9.0"), release("v0.10.0"), release("v0.2.0"))  # by number, and not by its place
    expected = {
        "version": VERSION,
        "state": "newer",
        "latest": "0.10.0",
        "url": PAGE + "v0.10.0",
        "checked_at": time.on(0),
    }
    assert client.post("/updates/check").json() == expected
    assert client.get("/updates").json() == expected


@pytest.mark.parametrize("tag", [f"v{VERSION}", "v0.0.9"])
def test_the_same_version_or_an_older_one_is_no_news(client: TestClient, page: ReleasePage, tag: str) -> None:
    page.lists(release(tag))
    got = client.post("/updates/check").json()
    assert (got["state"], got["latest"]) == ("current", tag[1:]) and "url" not in got


@pytest.mark.parametrize(
    "other",
    [
        release("v9.0.0", prerelease=True),
        release("v9.0.0", draft=True),
        release("voice-1", prerelease=True),
        release("voice-1"),
        release("v9.0.0-rc.1"),
        release("v9.0"),
        release("9.0.0"),
        release("v09.0.0"),
        release("v9.0.0\n"),
        release("v٩.0.0"),
        {"tag_name": "v9.0.0", "html_url": PAGE + "v9.0.0"},  # it does not say that it is no draft
        {**release("v9.0.0"), "tag_name": None},
        "v9.0.0",
    ],
)
def test_what_is_not_a_finished_version_never_counts(
    client: TestClient, daemon: Daemon, page: ReleasePage, other: Any
) -> None:
    page.lists(other, release(f"v{VERSION}"))
    assert client.post("/updates/check").json()["state"] == "current"
    page.lists(other, release("v0.2.0"))
    updates._look(daemon, 0)
    assert client.get("/updates").json()["latest"] == "0.2.0"


def offline() -> httpx.Response:
    raise httpx.ConnectError("no network")


FAILS: dict[str, Callable[[ReleasePage], Any]] = {
    "offline": lambda p: setattr(p, "answer", offline),
    "not json": lambda p: p.says(b"<html>"),
    "cut short": lambda p: p.says(b'[{"tag_name": "v9'),
    "not a list": lambda p: p.says({"message": "Not Found"}),
    "too deep": lambda p: p.says(b"[" * 200_000),
    "rate limited": lambda p: p.says({"message": "API rate limit exceeded"}, 403),
    "too many": lambda p: p.says([release("v9.0.0")], 429),
    "gone wrong": lambda p: p.says(b"", 502),
    "redirected": lambda p: p.says([release("v9.0.0")], 301, location="https://api.github.com/other"),
    "packed": lambda p: p.says(
        gzip.compress(json.dumps([release("v9.0.0")]).encode()), **{"content-encoding": "gzip"}
    ),
}


@pytest.mark.parametrize("why", FAILS)
def test_an_answer_that_cannot_be_used_is_a_failure_and_moves_the_time(
    client: TestClient, page: ReleasePage, time: Clock, why: str
) -> None:
    FAILS[why](page)
    assert client.post("/updates/check").json() == {
        "version": VERSION,
        "state": "failed",
        "checked_at": time.on(0),
    }
    assert len(page.asked) == 1  # a redirect is not followed, and nothing is tried twice


def test_no_more_is_read_than_an_answer_can_need(client: TestClient, page: ReleasePage) -> None:
    read = 0

    def parts() -> Iterator[bytes]:
        nonlocal read
        while read < 4 * updates.BYTES_MAX:
            read += 65_536
            yield b" " * 65_536

    page.answer = lambda: httpx.Response(200, content=parts())
    assert client.post("/updates/check").json()["state"] == "failed"
    assert read <= updates.BYTES_MAX + 65_536


def test_the_persons_proxy_is_not_asked(
    client: TestClient, page: ReleasePage, monkeypatch: pytest.MonkeyPatch
) -> None:
    made: list[dict[str, Any]] = []
    real = httpx.Client

    def spy(**how: Any) -> httpx.Client:
        made.append(how)
        return real(**how)

    monkeypatch.setattr(updates.httpx, "Client", spy)  # a client with a transport of its own asks no proxy
    client.post("/updates/check")
    assert [how["trust_env"] for how in made] == [False] and len(page.asked) == 1


def test_an_answer_that_trickles_is_let_go(
    client: TestClient, page: ReleasePage, monkeypatch: pytest.MonkeyPatch
) -> None:
    page.lists(release("v9.0.0"))
    monkeypatch.setattr(updates, "WHOLE_S", -1.0)
    assert client.post("/updates/check").json()["state"] == "failed"


@pytest.mark.parametrize(
    "url",
    [
        "https://example.com/xkazm04/athena-muse/releases/tag/v9.0.0",
        "https://github.com/someone/athena-muse/releases/tag/v9.0.0",
        "https://github.com/xkazm04/athena-muse-2/releases/tag/v9.0.0",
        "https://github.com/xkazm04/athena-muse/../../someone/else",
        "https://github.com/xkazm04/athena-muse/%2e%2e/%2e%2e/someone/else",
        "https://github.com/xkazm04/athena-muse/..\\..\\someone",
        "https://github.com@example.com/xkazm04/athena-muse/",
        "https://github.com:8443/xkazm04/athena-muse/releases",
        "https://github.com.example.com/xkazm04/athena-muse/releases",
        "http://github.com/xkazm04/athena-muse/releases/tag/v9.0.0",
        "file:///xkazm04/athena-muse/releases",
        "https://[github.com/xkazm04/athena-muse/",
        "https://github.com/xkazm04/athena-muse/ releases",
        "",
        None,
        7,
    ],
)
def test_a_release_whose_page_is_elsewhere_is_a_failure(
    client: TestClient, page: ReleasePage, url: Any
) -> None:
    page.lists(release("v9.0.0", html_url=url), release("v0.2.0"))
    got = client.post("/updates/check").json()
    assert got["state"] == "failed" and "url" not in got and "latest" not in got


# --- what stays known -------------------------------------------------------------------------------------


def test_a_newer_version_stays_known_when_a_later_look_fails(
    client: TestClient, page: ReleasePage, time: Clock
) -> None:
    page.lists(release("v0.2.0"))
    client.post("/updates/check")
    page.answer = offline
    later = time.on(HOUR)
    got = client.post("/updates/check").json()
    assert len(page.asked) == 2
    assert (got["state"], got["latest"], got["checked_at"]) == ("newer", "0.2.0", later)


def test_a_release_taken_back_is_no_longer_named(client: TestClient, page: ReleasePage, time: Clock) -> None:
    page.lists(release("v0.2.0"))
    client.post("/updates/check")
    page.lists()
    time.on(HOUR)
    got = client.post("/updates/check").json()
    assert got["state"] == "current" and "latest" not in got


def test_once_the_newer_version_runs_it_is_no_news(
    client: TestClient, page: ReleasePage, monkeypatch: pytest.MonkeyPatch
) -> None:
    page.lists(release("v0.2.0"))
    client.post("/updates/check")
    monkeypatch.setattr(updates, "VERSION", "0.2.0")
    assert client.get("/updates").json()["state"] == "current" and len(page.asked) == 1


@pytest.mark.parametrize(
    "row",
    [
        "{",
        "[]",
        "7",
        "null",
        "{}",
        '{"ok": true}',
        '{"ok": true, "checked_at": 3}',
        '{"ok": 1, "checked_at": "x"}',
    ],
)
def test_a_row_that_cannot_be_read_is_as_if_nothing_was_asked(
    client: TestClient, daemon: Daemon, page: ReleasePage, row: str
) -> None:
    daemon.settings.set(updates.KEPT, row)
    assert client.get("/updates").json()["state"] == "unread"
    updates.poll(daemon)
    assert client.get("/updates").json()["state"] == "current" and len(page.asked) == 1


def test_a_page_kept_from_elsewhere_is_never_handed_to_the_window(
    client: TestClient, daemon: Daemon, page: ReleasePage
) -> None:
    kept = {"ok": True, "checked_at": clock.now_iso(), "latest": "9.0.0", "url": "https://example.com/"}
    daemon.settings.set(updates.KEPT, json.dumps(kept))
    assert client.get("/updates").json() == {
        "version": VERSION,
        "state": "current",
        "checked_at": kept["checked_at"],
    }


# --- when nobody is asked ---------------------------------------------------------------------------------


def test_the_refusals_come_in_their_order(
    client: TestClient, daemon: Daemon, page: ReleasePage, monkeypatch: pytest.MonkeyPatch
) -> None:
    page.lists(release("v0.2.0"))
    client.post("/updates/check")  # known already, and still not said
    before = len(page.asked)

    def both(state: str) -> None:
        for got in (client.get("/updates"), client.post("/updates/check")):
            assert got.json() == {"version": VERSION, "state": state}
        updates._look(daemon, 0)
        assert len(page.asked) == before

    daemon.settings.set_local_only(True)
    both("local_only")
    daemon.usage.params.set("update_check", False)
    both("off")
    for value in ("0", "true", "", None):
        monkeypatch.delenv("ATHENA_PACKAGED") if value is None else monkeypatch.setenv(
            "ATHENA_PACKAGED", value
        )
        both("development")


def test_a_held_button_is_one_question(client: TestClient, page: ReleasePage, time: Clock) -> None:
    first = client.post("/updates/check").json()
    time.on(updates.PRESS_S - 1)
    assert client.post("/updates/check").json() == first and len(page.asked) == 1
    time.on(1)
    client.post("/updates/check")
    assert len(page.asked) == 2


def test_two_presses_at_once_are_one_question(daemon: Daemon, page: ReleasePage) -> None:
    going, on = threading.Event(), threading.Event()

    def slow() -> httpx.Response:
        going.set()
        assert on.wait(10)
        return page.reply([release("v0.2.0")])

    page.answer = slow
    got: list[Any] = []
    presses = [threading.Thread(target=lambda: got.append(updates.check(daemon))) for _ in range(2)]
    presses[0].start()
    assert going.wait(10)
    presses[1].start()
    on.set()
    for press in presses:
        press.join(10)
    assert [g["state"] for g in got] == ["newer", "newer"] and len(page.asked) == 1


# --- the daemon's own rhythm ------------------------------------------------------------------------------


def test_the_loop_asks_once_in_the_hours_set_failures_and_restarts_included(
    tmp_path: Path, page: ReleasePage, time: Clock
) -> None:
    page.answer = offline
    daemon = Daemon.open(tmp_path / "data")
    try:
        updates.poll(daemon)
        time.on(24 * HOUR - 1)
        updates.poll(daemon)
        assert len(page.asked) == 1  # it failed, and is not asked again and again for that
        daemon.store.close()
        daemon = Daemon.open(tmp_path / "data")
        updates.poll(daemon)
        assert len(page.asked) == 1
        time.on(1)
        updates.poll(daemon)
        assert len(page.asked) == 2
        daemon.usage.params.set("update_check_hours", 6)
        time.on(6 * HOUR)
        updates.poll(daemon)
        assert len(page.asked) == 3
        time.on(-48 * HOUR)  # the clock was set back: the last question lies ahead of it
        updates.poll(daemon)
        assert len(page.asked) == 4
    finally:
        daemon.store.close()


def test_the_loop_that_reads_the_plans_asks_and_the_windows_hear_of_it(
    daemon: Daemon, page: ReleasePage, monkeypatch: pytest.MonkeyPatch
) -> None:
    page.lists(release("v0.2.0"))
    told = heard(daemon)
    monkeypatch.setattr(daemon.usage, "round", lambda _: 1 / 0)  # its trouble does not stop this one

    async def one_tick(_: float) -> None:
        raise asyncio.CancelledError

    monkeypatch.setattr(part.asyncio, "sleep", one_tick)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(daemon.usage.watch(daemon))
    assert updates.view(daemon)["state"] == "newer" and told == [{"type": "usage"}]
    updates.poll(daemon)
    assert len(told) == 1  # nothing was due, so nothing is said


# --- the two settings, in a chat --------------------------------------------------------------------------


def test_both_settings_are_changed_in_a_chat(signing: Daemon, page: ReleasePage) -> None:
    def ask(source: Any, **args: Any) -> Any:
        return turn.dispatch(signing, "", ToolCall("u1", "usage_set", args), source=source)

    with live() as source:
        assert ask(source, key="update_check", value=False).card is None
        assert ask(source, key="update_check_hours", value=48).card is None
    assert updates.view(signing)["state"] == "off"
    assert signing.usage.params.number("update_check_hours") == 48
    with live() as source:  # a turn that read something from outside: the person signs
        turn.dispatch(signing, "", ToolCall("u0", "no_such_tool", {}), source=source)
        assert "Nothing has changed yet" in ask(source, key="update_check", value=True).result
    [card] = waiting(signing)
    assert updates.view(signing)["state"] == "off"
    signing.gate.resolve(card["id"], "approve")
    assert updates.view(signing)["state"] == "unread"

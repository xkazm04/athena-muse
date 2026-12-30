"""The free trial from end to end, with both sides as they are: the app's daemon and the gateway of
`services/trial`, which talk over loopback. Only Google, Anthropic and Stripe are played
(`athena_trial/local.py`). Each side has its own tests against a stand-in of the other; this one shows that
the two fit."""

from __future__ import annotations

import socket
import threading
import urllib.parse
from collections.abc import Iterator
from typing import Any

import httpx
import pytest
import uvicorn
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.server import create_app
from athena.trial import part
from athena_trial.contract import back
from athena_trial.local import Local
from trial_app_kit import until

#: An answer of the stand-in takes a few cents of it, so two or three are all there is.
GIFT = "0.03"


class Way:
    """One person at an Athena, and a browser that presses what they press."""

    def __init__(self, daemon: Daemon, local: Local, url: str) -> None:
        self.daemon, self.local, self.url = daemon, local, url
        self.app = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
        self.browser = httpx.Client(follow_redirects=True, timeout=10)

    def view(self) -> dict[str, Any]:
        found: dict[str, Any] = self.app.get("/trial").json()
        return found

    def looks(self) -> dict[str, Any]:
        found: dict[str, Any] = self.app.post("/trial/refresh").json()
        return found

    def press(self, page: str, button: str) -> httpx.Response:
        assert self.browser.get(page).status_code == 200
        at, _, asked = page.partition("?")
        return self.browser.post(f"{at}/{button}" + (f"?{asked}" if asked else ""))

    def invited(self) -> None:
        page = self.app.post("/trial/ask").json()["asking"]["url"]
        assert self.press(page, "yes").status_code == 200
        until(lambda: self.view()["state"] == "active")
        assert self.app.post("/settings/engine", json={"engine": "athena_trial"}).status_code == 200

    def asks(self) -> str:
        """The code of what stopped the answer, "" when there was one."""
        got = self.app.post("/run", json={"text": "What should I do first?", "space_id": ""})
        assert got.status_code == 200, got.text
        [error] = [e for e in got.iter_lines() if '"error"' in e] or [""]
        return next((c for c in ("used_up", "too_little_left") if f"trial.refused.{c}" in error), error)

    def uses_it_up(self) -> str:
        for _ in range(60):
            if why := self.asks():
                return why
        raise AssertionError("it is never used up")


@pytest.fixture
def way(disk: Daemon, monkeypatch: pytest.MonkeyPatch) -> Iterator[Way]:
    with socket.socket() as held:
        held.bind(("127.0.0.1", 0))
        port = held.getsockname()[1]
        local = Local(gift=GIFT, pause_s=0.0, port=port)
        server = uvicorn.Server(uvicorn.Config(local.app, log_level="warning", access_log=False))
        held.listen(64)
        thread = threading.Thread(target=server.run, kwargs={"sockets": [held]}, daemon=True)
        thread.start()
        url = f"http://127.0.0.1:{port}"
        monkeypatch.setenv("ATHENA_TRIAL_URL", url)
        monkeypatch.setenv("ATHENA_TRIAL_PAGE", f"{url}/stand-in/try")
        monkeypatch.setattr(part, "SETTLES_S", 0.0)
        monkeypatch.setattr(part, "AGAIN_S", 0.05)
        until(lambda: server.started)
        try:
            yield Way(disk, local, url)
        finally:
            disk.trial.close()
            server.should_exit = True
            thread.join(10)


def test_from_the_invitation_to_a_paid_month(way: Way) -> None:
    way.invited()
    assert way.view()["left_usd"] == float(GIFT) and way.view()["plan_offered"] is True
    assert way.asks() == ""
    until(lambda: 0 < way.view()["left_usd"] < float(GIFT))

    why = way.uses_it_up()
    assert why in ("used_up", "too_little_left")
    stands = way.looks()
    assert stands["left_usd"] < 0.02 and way.asks() == why

    page = way.app.post("/trial/plan").json()
    assert page["page"] == "take"
    assert "Nothing was paid" in way.press(page["url"], "cancel").text
    assert way.looks()["left_usd"] == stands["left_usd"]  # going back from a page is no payment
    assert "Thank you" in way.press(page["url"], "pay").text
    stands = way.looks()
    assert stands["state"] == "active" and stands["plan"]["state"] == "active" and stands["left_usd"] >= 10
    assert stands["granted_usd"] == 10  # the package before it is no part of the month
    assert way.asks() == ""
    assert way.app.post("/trial/plan").json()["page"] == "manage"


def test_a_no_on_the_page_and_a_code_typed_instead(way: Way) -> None:
    page = way.app.post("/trial/ask").json()["asking"]["url"]
    way.press(page, "no")
    until(lambda: way.view().get("reason_code", {}).get("code") == "trial.denied")
    shown = way.press(f"{way.url}/stand-in/try", "yes").text
    code = shown.partition("<p>")[2].split()[0]
    assert (
        way.app.post("/trial/code", json={"code": code.lower().replace("-", " ")}).json()["state"] == "active"
    )
    assert way.app.delete("/trial").json()["state"] == "none"


def test_ended_by_the_owner_and_paused_for_everybody(way: Way) -> None:
    way.invited()
    way.local.command("pause")
    assert way.looks()["state"] == "paused"
    way.local.command("resume")
    assert way.looks()["state"] == "active"
    way.local.command("stop you@example.com")
    assert way.looks()["state"] == "stopped"


@pytest.mark.parametrize(
    "to",
    [
        "https://127.0.0.1:5000/callback",
        "http://127.0.0.1/callback",
        "http://127.0.0.1:5000/callback?x=1",
        "http://127.0.0.1:5000/callback\n",
        "http://127.0.0.1:5000@other.example/callback",
        "http://127.0.0.1:5000/other",
        "http://localhost:5000/callback",
        "http://other.example:5000/callback",
        "",
    ],
)
def test_a_code_is_sent_to_this_computer_only(to: str) -> None:
    assert back(to, "s", code="ABCD-2345") is None


def test_the_way_back_carries_the_answer_and_the_state() -> None:
    there = back("http://127.0.0.1:5000/callback", "a&b", code="ABCD-2345")
    assert there is not None
    asked = urllib.parse.parse_qs(urllib.parse.urlsplit(there).query)
    assert asked == {"code": ["ABCD-2345"], "state": ["a&b"]}

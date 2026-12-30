"""Taking an invitation (docs/features/trial.md): the browser's way over a listener on this computer, a typed
code as the second way, every failure in words with a code, and the pass and its key pair sealed and nowhere
else. The real daemon against the stand-in gateway, over loopback."""

from __future__ import annotations

import contextlib
import json
import logging
import os
import time
import urllib.parse
from pathlib import Path
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena import export
from athena.app import Daemon
from athena.connectors import oauth
from athena.connectors.seal import MemorySeal, SealUnavailable
from athena.contracts import TrialView
from athena.engine.sign_in import program_env
from athena.people import keys as people_keys
from athena.trial import custody, part
from contract_kit import _py_keys
from trial_app_kit import Gateway, Person, gateway, person, until

__all__ = ["gateway", "person"]


def browser(url: str) -> httpx.Response:
    """Follows the page as a browser does, back to the listener."""
    with httpx.Client(follow_redirects=True, timeout=15) as client:
        return client.get(url)


def comes_too_late(url: str) -> None:
    """The listener is closed, or about to be and takes nothing more."""
    with contextlib.suppress(httpx.HTTPError):
        assert browser(url).status_code == 404


def reason(answer: dict[str, Any]) -> str:
    code: str = answer["reason_code"]["code"]
    return code


# --- the browser's way ------------------------------------------------------------------------------------


def test_the_browser_brings_the_pass(person: Person, gateway: Gateway) -> None:
    before = person.view()
    assert (before["offered"], before["state"], before["in_use"]) == (True, "none", False)
    asked = person.client.post("/trial/ask").json()
    assert asked["state"] == "asking"
    query = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(asked["asking"]["url"]).query))
    assert query["code_challenge_method"] == "S256" and query["redirect_uri"].startswith("http://127.0.0.1:")
    said = browser(asked["asking"]["url"])
    assert said.status_code == 200 and "You can close this tab" in said.text
    until(lambda: person.view()["state"] == "active")
    now = person.view()
    assert set(now) <= set(_py_keys("TrialView")) and "asking" not in now
    assert (now["granted_usd"], now["spent_usd"], now["left_usd"]) == (5.0, 0.0, 5.0)
    [exchange] = gateway.calls("passes")
    assert exchange.json()["verifier"] and query["code_challenge"] not in exchange.body.decode()


def test_an_invitation_is_no_choice_of_an_engine(person: Person) -> None:
    """Chosen by the person, never a default and never a fallback (ADR 0032)."""
    before = person.client.get("/settings").json()
    person.takes()
    after = person.client.get("/settings").json()
    assert (
        (after["engine"], after["source"]) == (before["engine"], before["source"]) == ("scripted", "default")
    )
    assert person.view()["in_use"] is False
    person.chooses()
    assert person.view()["in_use"] is True


def test_only_the_browser_that_was_sent_is_believed(person: Person, gateway: Gateway) -> None:
    url = person.client.post("/trial/ask").json()["asking"]["url"]
    back = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))["redirect_uri"]
    stray = httpx.get(back, params={"code": gateway.new_code(), "state": "made.up"})
    assert stray.status_code == 404
    assert person.view()["state"] == "asking" and gateway.calls("passes") == []


def test_a_no_on_the_page_says_so_and_it_can_be_asked_again(person: Person, gateway: Gateway) -> None:
    gateway.page_says = "access_denied"
    browser(person.client.post("/trial/ask").json()["asking"]["url"])
    until(lambda: person.view()["state"] == "none")
    assert reason(person.view()) == "trial.denied"
    gateway.page_says = ""
    asked = person.client.post("/trial/ask").json()
    assert asked["state"] == "asking" and "reason" not in asked


def test_a_page_left_open_too_long_says_so(person: Person, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(part, "FLOW_TTL_S", 0.05)
    person.client.post("/trial/ask")
    until(lambda: person.view()["state"] == "none")
    assert reason(person.view()) == "trial.late"
    assert oauth.FLOW_TTL_S == 600  # ten minutes, as the design says


def test_the_waiting_can_be_given_up(person: Person, gateway: Gateway) -> None:
    url = person.client.post("/trial/ask").json()["asking"]["url"]
    assert person.client.delete("/trial/ask").json()["state"] == "none"
    comes_too_late(url)
    assert "reason" not in person.view() and gateway.calls("passes") == []


def test_a_code_that_comes_as_they_give_up_keeps_nothing(
    person: Person, gateway: Gateway, monkeypatch: pytest.MonkeyPatch
) -> None:
    exchange = part.gateway.redeem

    def slowly(*args: Any) -> Any:
        got = exchange(*args)
        person.client.delete("/trial/ask")
        return got

    monkeypatch.setattr(part.gateway, "redeem", slowly)
    browser(person.client.post("/trial/ask").json()["asking"]["url"])
    time.sleep(0.3)  # the browser is answered at once; what the exchange does after that is what counts
    assert person.view()["state"] == "none" and not person.daemon.trial.has_pass()


def test_the_daemons_end_closes_the_listener(person: Person, gateway: Gateway) -> None:
    url = person.client.post("/trial/ask").json()["asking"]["url"]
    person.daemon.trial.close()
    comes_too_late(url)
    assert gateway.calls("passes") == []


# --- a typed code -----------------------------------------------------------------------------------------


def test_a_typed_code_is_the_second_way(person: Person, gateway: Gateway) -> None:
    person.client.post("/trial/ask")
    code = gateway.new_code().replace("-", " ").lower()
    got = person.client.post("/trial/code", json={"code": code}).json()
    assert got["state"] == "active" and "asking" not in got  # the browser is not waited for any more
    assert "verifier" not in gateway.calls("passes")[0].json()


@pytest.mark.parametrize("word", ["code_wrong", "too_many_tries", "not_invited"])
def test_each_refusal_of_a_code_has_its_words(person: Person, gateway: Gateway, word: str) -> None:
    gateway.refusals["passes"] = [word]
    got = person.client.post("/trial/code", json={"code": gateway.new_code()})
    assert got.status_code == 400 and reason(got.json()) == f"trial.refused.{word}"
    assert "own words" not in got.text  # the gateway's English for itself is not the app's
    assert person.view()["state"] == "none"


def test_a_code_that_cannot_be_one_is_not_sent(person: Person, gateway: Gateway) -> None:
    got = person.client.post("/trial/code", json={"code": "hello"})
    assert got.status_code == 400 and reason(got.json()) == "trial.code_form"
    assert gateway.seen == []


def test_a_service_that_does_not_answer_is_said(person: Person, gateway: Gateway) -> None:
    gateway.down = True
    got = person.client.post("/trial/code", json={"code": gateway.new_code()})
    assert got.status_code == 503 and reason(got.json()) == "trial.unreachable"


def test_local_only_lets_nothing_be_taken(person: Person, gateway: Gateway) -> None:
    person.client.post("/settings/local-only", json={"local_only": True})
    for path, body in (("/trial/ask", {}), ("/trial/code", {"code": gateway.new_code()})):
        got = person.client.post(path, json=body)
        assert got.status_code == 503 and reason(got.json()) == "trial.local_only"
    assert gateway.seen == []


def test_without_a_page_only_the_browsers_way_is_closed(
    person: Person, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("ATHENA_TRIAL_PAGE")
    got = person.client.post("/trial/ask")
    assert got.status_code == 503 and reason(got.json()) == "trial.no_page"
    assert person.takes()["state"] == "active"


# --- the pass and its key ---------------------------------------------------------------------------------


def test_the_key_pair_is_the_trials_alone(person: Person, gateway: Gateway, disk: Daemon) -> None:
    person.takes()
    [public] = gateway.passes.values()
    assert public != people_keys.load_or_mint(disk.data_dir).public_b64
    person.takes()  # taken again: a new pair, and the first pass is over
    [again] = gateway.passes.values()
    assert again != public


def test_the_pass_is_kept_sealed_and_nowhere_else(
    person: Person, gateway: Gateway, disk: Daemon, caplog: pytest.LogCaptureFixture, tmp_path: Path
) -> None:
    caplog.set_level(logging.DEBUG)
    person.takes()
    person.chooses()
    person.asks()
    until(lambda: person.view()["left_usd"] < 5)
    gateway.refusals["messages"] = ["used_up"]
    person.asks()
    [secret] = gateway.passes
    seed = json.loads(disk.trial.custody._seal.unseal(custody.SEAL_NAME))["seed"]  # type: ignore[union-attr]
    answers = [
        person.client.get(path).text
        for path in ("/trial", "/settings", "/usage/across", "/engine", "/export", "/ledger", "/usage")
    ]
    with disk.store.snapshot() as db:
        answers.append(json.dumps(export.bundle(db)))
    answers += [caplog.text, repr(disk.trial.custody), repr(disk.trial.custody.held())]
    # no program Athena starts is handed it
    answers += [
        json.dumps(dict(os.environ)),
        json.dumps(program_env("codex")),
        json.dumps(program_env("claude_code")),
    ]
    for text in answers:
        assert secret not in text and seed not in text
    assert disk.data_dir is not None
    for path in disk.data_dir.rglob("*"):
        if path.is_file() and path.suffix != ".sealed":
            raw = path.read_bytes()
            assert secret.encode() not in raw and seed.encode() not in raw, path.name


def test_it_is_there_after_a_new_start(person: Person, disk: Daemon) -> None:
    person.takes()
    again = Daemon.open(disk.data_dir)
    try:
        assert again.trial.has_pass() and again.trial.view()["left_usd"] == 5.0
    finally:
        again.trial.close()
        again.store.close()


def test_a_pass_from_another_computer_says_to_take_it_again(person: Person, disk: Daemon) -> None:
    person.takes()

    class Foreign(MemorySeal):
        def holds(self, name: str) -> bool:
            return True

    disk.trial._custody = custody.Custody(None, seal=Foreign())
    now = person.view()
    assert now["state"] == "none" and reason(now) == "trial.locked"


def test_a_seal_that_cannot_keep_it_takes_nothing(person: Person, disk: Daemon) -> None:
    class Full(MemorySeal):
        def seal(self, name: str, value: str) -> None:
            raise SealUnavailable("the disk is full")

    disk.trial._custody = custody.Custody(None, seal=Full())
    got = person.client.post("/trial/code", json={"code": person.gateway.new_code()})
    assert reason(got.json()) == "trial.no_seal"
    assert person.view()["state"] == "none"


# --- giving it back ---------------------------------------------------------------------------------------


@pytest.mark.parametrize("answers", [True, False])
def test_the_pass_is_given_back_here_whether_or_not_it_can_be_told(
    person: Person, gateway: Gateway, answers: bool
) -> None:
    person.takes()
    person.chooses()
    gateway.down = not answers
    got = person.client.delete("/trial").json()
    assert got["state"] == "none" and "left_usd" not in got
    assert (gateway.passes == {}) is answers
    # the engine stays the one that was chosen and says what it lacks; no other takes its place (ADR 0032)
    status = person.client.get("/engine").json()
    assert status["engine"] == "athena_trial" and "no invitation was taken" in status["blocked"]


def test_every_route_answers_a_trial_view(person: Person) -> None:
    keys = _py_keys("TrialView")
    must = {k for k, optional in keys.items() if not optional}
    calls = [
        person.client.get("/trial"),
        person.client.post("/trial/ask"),
        person.client.delete("/trial/ask"),
        person.client.post("/trial/code", json={"code": person.gateway.new_code()}),
        person.client.post("/trial/refresh"),
        person.client.delete("/trial"),
    ]
    for got in calls:
        answer: TrialView = got.json()
        assert got.status_code == 200 and must <= set(answer) <= set(keys)


def test_the_routes_ask_for_the_daemons_token(person: Person, disk: Daemon) -> None:
    from athena.server import create_app

    stranger = TestClient(create_app(disk, token="t"))
    assert stranger.get("/trial").status_code == 401 and stranger.delete("/trial").status_code == 401

"""Slack on the person's own Slack app (ADR 0097), against a fake Slack: the key pasted and checked at
once (Slack answers 200 to a refusal, which the spec's envelope reads), the account named with its
workspace and keyed by the member id, a key Slack stops accepting, and the three tools: a send carries
the twin's key as metadata and goes into the thread it names; a refusal is known not sent, a 429 is
never retried and a 5xx is an outcome nobody heard; a send is found again by its key or by its exact
words since it was tried. Nothing reaches a network."""

from __future__ import annotations

import json
from collections.abc import Iterator, Mapping
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest
from starlette.testclient import TestClient

from athena import contracts
from athena.app import Daemon
from athena.connectors.part import Connectors
from athena.connectors.providers import slack
from athena.connectors.service import ServiceError, services_for
from athena.contracts import ConnectFlow, Connection
from connectors_kit import FakeProvider, as_said, assert_plain, conforms, connectors_over, vault_over

KEY = "xoxp-1111-2222-3333-test0123456789"
ME = "U0ALEX01"
THEM = "U0LUMEN1"
DM = "D0LUMEN1"
SEND_KEY = "tw0123456789abcdef0123456789ab"


class SlackFake:
    """Slack's side. `token_ok` is whether it accepts the key; `history` holds each conversation's
    messages, newest first as Slack lists them; every post is kept and added to its conversation."""

    def __init__(self) -> None:
        self.token_ok = True
        self.post_status = 200
        self.post_error = ""
        self.keep_metadata = True
        self.history: dict[str, list[dict[str, Any]]] = {DM: []}
        self.posted: list[dict[str, Any]] = []
        self.clock = 1_730_192_400

    def __call__(self, method: str, url: str, headers: Mapping[str, str], body: bytes | None) -> Any:
        parts = urlsplit(url)
        assert parts.hostname == "slack.com", url
        name = parts.path.removeprefix("/api/")
        query = {k: v[0] for k, v in parse_qs(parts.query).items()}
        if not self.token_ok:
            return 200, {"ok": False, "error": "invalid_auth"}
        if name == "auth.test":
            return 200, {"ok": True, "user": "alex", "user_id": ME, "team": "Low Tide", "team_id": "T01"}
        if name == "users.info":
            return 200, {"ok": True, "user": {"id": query["user"], "real_name": "Lumen Vale"}}
        if name in ("conversations.history", "conversations.replies"):
            found = self.history.get(query["channel"])
            if found is None:
                return 200, {"ok": False, "error": "channel_not_found"}
            return 200, {"ok": True, "messages": found}
        if name == "chat.postMessage":
            if self.post_status != 200:
                return self.post_status, {"ok": False, "error": "internal_error"}, {"Retry-After": "30"}
            if self.post_error:
                return 200, {"ok": False, "error": self.post_error}
            payload = json.loads(body or b"{}")
            self.clock += 1
            ts = f"{self.clock}.000100"
            message: dict[str, Any] = {"type": "message", "user": ME, "text": payload["text"], "ts": ts}
            if self.keep_metadata and "metadata" in payload:
                message["metadata"] = payload["metadata"]
            self.posted.append(payload)
            self.history.setdefault(payload["channel"], []).insert(0, message)
            return 200, {"ok": True, "channel": payload["channel"], "ts": ts, "message": message}
        return 200, {"ok": False, "error": "unknown_method"}


class Setup:
    def __init__(self, daemon: Daemon, client: TestClient, root: Path) -> None:
        self.slack = SlackFake()
        self.provider = FakeProvider(script=self.slack)
        daemon.connectors = connectors_over(root, self.provider)
        self.connectors: Connectors = daemon.connectors
        self.client = client
        self.answers: list[str] = []

    def call(self, method: str, key: str, body: Any = None) -> Any:
        r = self.client.request(method, contracts.ROUTES[key].format(kind="slack"), json=body)
        self.answers.append(r.text)
        return r

    def connect(self, body: dict[str, str]) -> ConnectFlow:
        r = self.call("POST", "connector_connect", body)
        assert r.status_code == 200, r.text
        conforms(r.json(), ConnectFlow)
        assert_plain(r.json().get("detail", ""))
        return as_said(r.json())  # type: ignore[no-any-return]

    def connection(self) -> Connection:
        listed = self.call("GET", "connectors").json()["connections"]
        found: Connection = next(c for c in listed if c["kind"] == "slack")
        conforms(found, Connection)
        assert_plain(found.get("problem", ""))
        return found


@pytest.fixture
def setup(daemon: Daemon, client: TestClient, tmp_path: Path) -> Iterator[Setup]:
    built = Setup(daemon, client, tmp_path / "connectors")
    yield built
    built.connectors.close()
    assert all(KEY not in text for text in built.answers)


def test_a_slack_key_is_checked_at_once_and_names_the_workspace(setup: Setup) -> None:
    assert "User OAuth Token" in setup.connection()["guide"]
    assert setup.connect({"key": KEY}) == {"state": "done", "detail": "Connected as alex (Low Tide)."}
    (probe,) = setup.provider.seen
    assert probe.path == "/api/auth.test" and probe.headers["Authorization"] == f"Bearer {KEY}"
    found = setup.connection()
    assert found["status"] == "connected" and found["account"] == "alex (Low Tide)"
    assert found["writes"] is False and "guide" not in found
    assert setup.connectors.vault.record("slack").account == ME  # the switches are keyed by member id
    assert setup.call("GET", "connector_flow").json() == {"state": "idle"}


def test_a_key_slack_refuses_with_200_is_refused_and_nothing_is_kept(setup: Setup) -> None:
    setup.slack.token_ok = False
    flow = setup.connect({"key": KEY})
    assert flow == {
        "state": "failed",
        "detail": "Slack did not accept that key. Check that you copied all of it.",
    }
    assert setup.connection()["status"] == "disconnected"
    for body in ({}, {"client_id": "x", "client_secret": "y"}):
        assert setup.call("POST", "connector_connect", body).status_code == 400


def test_a_key_slack_stops_accepting_is_broken_at_the_next_check(setup: Setup) -> None:
    setup.connect({"key": KEY})
    setup.slack.token_ok = False
    r = setup.call("POST", "connector_probe")
    assert r.status_code == 200 and r.json()["problem"] == (
        "Slack stopped accepting the key at the last check. Paste a new one."
    )
    # A call that meets the same refusal records the same verdict.
    setup.slack.token_ok = True
    setup.call("POST", "connector_probe")
    assert "problem" not in setup.connection()
    setup.slack.token_ok = False
    status, body = setup.connectors.vault.request("slack", "GET", f"{slack.API}/auth.test")
    assert status == 200 and body["ok"] is False
    assert setup.connectors.vault.record("slack").health == "broken"


# -- the tools ----------------------------------------------------------------------------------------


def slack_service(tmp_path: Path, fake: SlackFake) -> Any:
    vault = vault_over(tmp_path / "c", FakeProvider(script=fake))
    vault.connect_token("slack", KEY)
    vault.set_writes("slack", True)
    return services_for(vault)["slack"]


def test_a_twins_send_carries_its_key_and_goes_into_the_thread_it_names(tmp_path: Path) -> None:
    fake = SlackFake()
    service = slack_service(tmp_path, fake)
    result = service.send_for_twin(
        {"conversation": f"{DM}/1730192300.000100", "text": "Friday works.", "idempotency_key": SEND_KEY}
    )
    assert result.ok and result.data["thread_id"] == DM and result.data["id"].endswith(".000100")
    (posted,) = fake.posted
    assert posted == {
        "channel": DM,
        "text": "Friday works.",
        "thread_ts": "1730192300.000100",
        "metadata": {"event_type": "athena_send", "event_payload": {"key": SEND_KEY}},
    }


def test_a_refusal_is_known_not_sent_a_429_is_not_retried_and_a_5xx_may_have_gone(tmp_path: Path) -> None:
    fake = SlackFake()
    service = slack_service(tmp_path, fake)
    body = {"conversation": DM, "text": "Hello", "idempotency_key": SEND_KEY}
    fake.post_error = "not_in_channel"
    refused = service.send_for_twin(body)
    assert not refused.ok and refused.error == "engine_error" and "not_in_channel" in refused.output
    fake.post_error = ""
    fake.post_status = 429
    before = len(service.vault.transport.seen)
    limited = service.send_for_twin(body)
    assert not limited.ok and limited.error == "engine_error" and "30 s" in limited.output
    assert len(service.vault.transport.seen) == before + 1, "a rate limit is never retried"
    fake.post_status = 503
    assert service.send_for_twin(body).error == "outcome_unknown"
    assert fake.posted == []


def test_a_send_is_found_again_by_its_key_or_by_its_words_since_it_was_tried(tmp_path: Path) -> None:
    fake = SlackFake()
    service = slack_service(tmp_path, fake)
    fake.history[DM] = [{"type": "message", "user": THEM, "text": "Friday?", "ts": "1730192300.000100"}]
    service.send_for_twin(
        {"conversation": DM, "text": "Friday works &amp; then some.", "idempotency_key": SEND_KEY}
    )
    found = service.find_sent(SEND_KEY, "", thread=DM)
    assert found is not None and found["thread_id"] == DM
    # Slack does not promise to keep metadata on a user token's message: found by the exact words.
    fake.keep_metadata = False
    other = "tw" + "e" * 30
    service.send_for_twin({"conversation": DM, "text": "See you there.", "idempotency_key": other})
    since = "2024-10-29T09:00:00Z"
    assert service.find_sent(other, "", thread=DM, text="See you there.", since=since) is not None
    assert service.find_sent(other, "", thread=DM, text="Something else.", since=since) is None
    # Words the person wrote long before the try are not the twin's send.
    assert (
        service.find_sent(other, "", thread=DM, text="See you there.", since="2030-01-01T00:00:00Z") is None
    )
    fake.history.pop(DM)
    with pytest.raises(ServiceError):
        service.find_sent(other, "", thread=DM, text="See you there.", since=since)


def test_a_conversation_reads_oldest_first_with_names_and_plain_words(tmp_path: Path) -> None:
    fake = SlackFake()
    service = slack_service(tmp_path, fake)
    fake.history[DM] = [
        {
            "type": "message",
            "user": ME,
            "text": "Sure &amp; <https://x.example|x.example>",
            "ts": "1730192500.000100",
        },
        {
            "type": "message",
            "subtype": "channel_join",
            "user": THEM,
            "text": "joined",
            "ts": "1730192400.000100",
        },
        {"type": "message", "user": THEM, "text": "Can we talk?", "ts": "1730192300.000100"},
    ]
    first, second = service.read_thread(DM)
    assert (first.sender, first.text, first.date) == (
        f"Lumen Vale <{THEM}>",
        "Can we talk?",
        "2024-10-29T08:58:20Z",
    )
    assert second.text == "Sure & https://x.example"
    with pytest.raises(ServiceError):
        service.read_thread("not a conversation")

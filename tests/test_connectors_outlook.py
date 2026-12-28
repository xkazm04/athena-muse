"""Outlook on the person's own Microsoft app registration (ADR 0097), against a fake Microsoft: the
sign-in from Connect to the browser's callback as a public client (no secret is ever sent, the scopes
ride with the code and every renewal), the account named by its address and keyed by its id, a lost
grant, disconnect, and the four tools over Graph (a reply through `/reply`, a first message through
`/sendMail`, each carrying the twin's key; a conversation read oldest first; Sent Items searched by
the key). Nothing reaches a network."""

from __future__ import annotations

import json
from collections.abc import Iterator, Mapping
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlsplit

import pytest
from starlette.testclient import TestClient

from athena import contracts
from athena.app import Daemon
from athena.connectors.part import Connectors
from athena.connectors.providers import outlook
from athena.connectors.service import services_for
from athena.connectors.vault import NeedsReauth
from athena.contracts import ConnectFlow, Connection
from connectors_kit import (
    FakeProvider,
    Seen,
    as_said,
    assert_plain,
    callback,
    conforms,
    connectors_over,
    state_of,
    vault_over,
)

APP = "00000000-1111-2222-3333-444444444444"
ME = "alex@lowtide.example"
GRAPH_ID = "AAMkAGI2TG93AAA="
ACCESS = "EwBwA8l6BAAU_test_access_0123456789"
REFRESH = "M.R3_BAY.test_refresh_0123456789"
KEY = "tw0123456789abcdef0123456789ab"


class Microsoft:
    """Microsoft's side: the token endpoint and Graph. `me` is what `/me` answers; `graph` answers
    everything else under graph.microsoft.com (a 404 without it)."""

    def __init__(self) -> None:
        self.me: dict[str, Any] = {"id": GRAPH_ID, "mail": ME, "userPrincipalName": ME}
        self.token_status = 200
        self.graph_status = 200
        self.messages: list[dict[str, Any]] = []
        self.sent: list[dict[str, Any]] = []

    def __call__(self, method: str, url: str, headers: Mapping[str, str], body: bytes | None) -> Any:
        parts = urlsplit(url)
        if parts.hostname == "login.microsoftonline.com":
            if self.token_status >= 300:
                return self.token_status, {"error": "invalid_grant"}
            return 200, {"access_token": ACCESS, "refresh_token": REFRESH, "expires_in": 3600}
        assert parts.hostname == "graph.microsoft.com", url
        if self.graph_status >= 300:
            return self.graph_status, {"error": {"code": "InvalidAuthenticationToken"}}
        path, query = parts.path, parse_qs(parts.query)
        if path == "/v1.0/me":
            return 200, self.me
        if path == "/v1.0/me/sendMail" and method == "POST":
            self.sent.append({"how": "new", **json.loads(body or b"{}")})
            return 202, b""
        if path.endswith("/reply") and method == "POST":
            self.sent.append(
                {"how": "reply", "to": unquote(path.split("/")[-2]), **json.loads(body or b"{}")}
            )
            return 202, b""
        if path == "/v1.0/me/messages" and "$filter" in query:
            wanted = query["$filter"][0].split("'")[1]
            return 200, {"value": [m for m in self.messages if m["conversationId"] == wanted]}
        if path == "/v1.0/me/mailFolders/sentitems/messages":
            key = query["$filter"][0].rsplit("'", 2)[-2]
            hits = [
                m
                for m in self.messages
                if any(p["value"] == key for p in m.get("singleValueExtendedProperties", []))
            ]
            return 200, {"value": hits[:1]}
        return 404, {"error": {"code": "ErrorItemNotFound"}}


def graph_message(mid: str, sender: str, text: str, when: str, *, key: str = "") -> dict[str, Any]:
    message: dict[str, Any] = {
        "id": mid,
        "conversationId": "CONV1=",
        "subject": "Feature on Friday?",
        "from": {"emailAddress": {"name": sender.split("@")[0].title(), "address": sender}},
        "toRecipients": [{"emailAddress": {"address": ME}}],
        "receivedDateTime": when,
        "internetMessageId": f"<{mid}@outlook.example>",
        "body": {"contentType": "text", "content": text},
    }
    if key:
        message["singleValueExtendedProperties"] = [{"id": outlook.KEY_PROPERTY, "value": key}]
    return message


class Setup:
    def __init__(self, daemon: Daemon, client: TestClient, root: Path) -> None:
        self.microsoft = Microsoft()
        self.provider = FakeProvider(script=self.microsoft)
        self.opened: list[str] = []
        daemon.connectors = connectors_over(root, self.provider, self.opened)
        self.connectors: Connectors = daemon.connectors
        self.client = client
        self.answers: list[str] = []

    def call(self, method: str, key: str, body: Any = None) -> Any:
        r = self.client.request(method, contracts.ROUTES[key].format(kind="outlook"), json=body)
        self.answers.append(r.text)
        return r

    def connect(self, body: dict[str, str]) -> ConnectFlow:
        r = self.call("POST", "connector_connect", body)
        assert r.status_code == 200, r.text
        conforms(r.json(), ConnectFlow)
        assert_plain(r.json().get("detail", ""))
        return as_said(r.json())  # type: ignore[no-any-return]

    def settled(self) -> ConnectFlow:
        flow = self.connectors.vault.flows.for_connector("outlook")
        assert flow is not None and flow.wait(60)
        r = self.call("GET", "connector_flow")
        conforms(r.json(), ConnectFlow)
        return as_said(r.json())  # type: ignore[no-any-return]

    def connection(self) -> Connection:
        listed = self.call("GET", "connectors").json()["connections"]
        found: Connection = next(c for c in listed if c["kind"] == "outlook")
        conforms(found, Connection)
        assert_plain(found.get("problem", ""))
        return found

    def signed_in(self) -> None:
        self.connect({"client_id": APP})
        url = self.opened[-1]
        status, _ = callback(url, state=state_of(url), code="the-code")
        assert status == 200 and self.settled()["state"] == "done"

    def seen(self, host: str) -> list[Seen]:
        return [s for s in self.provider.seen if urlsplit(s.url).hostname == host]


@pytest.fixture
def setup(daemon: Daemon, client: TestClient, tmp_path: Path) -> Iterator[Setup]:
    built = Setup(daemon, client, tmp_path / "connectors")
    yield built
    built.connectors.close()
    for secret in (ACCESS, REFRESH):
        assert all(secret not in text for text in built.answers), secret


def test_outlook_signs_in_as_a_public_client_and_never_sends_a_secret(setup: Setup) -> None:
    assert setup.connection() == {
        "kind": "outlook",
        "status": "disconnected",
        "writes": False,
        "guide": setup.connection()["guide"],
    }
    flow = setup.connect({"client_id": APP})
    url = flow.pop("url")
    assert flow == {"state": "waiting", "detail": "Finish signing in with Microsoft in your browser."}
    (opened,) = setup.opened
    query = parse_qs(urlsplit(opened).query)
    assert opened.startswith("https://login.microsoftonline.com/common/oauth2/v2.0/authorize")
    assert query["client_id"] == [APP] and query["code_challenge_method"] == ["S256"]
    assert query["scope"] == ["offline_access User.Read Mail.Read Mail.Send"]  # never Mail.ReadWrite
    # Microsoft's page takes http://localhost/callback and ignores the port.
    assert query["redirect_uri"][0].startswith("http://localhost:") and url == opened

    status, page = callback(opened, state=state_of(opened), code="the-code")
    assert status == 200 and "connected" in page
    assert setup.settled() == {"state": "done", "detail": f"Connected as {ME}."}
    (exchange,) = [s for s in setup.seen("login.microsoftonline.com")]
    assert exchange.form["code"] == "the-code" and exchange.form["client_id"] == APP
    assert "client_secret" not in exchange.form, "a public client sends no secret, not even an empty one"
    assert exchange.form["scope"] == "offline_access User.Read Mail.Read Mail.Send"
    assert exchange.form["code_verifier"]
    found = setup.connection()
    assert found["status"] == "connected" and found["account"] == ME and found["writes"] is False
    assert setup.connectors.vault.record("outlook").account == GRAPH_ID  # the switches are keyed by id


def test_a_personal_account_is_named_by_its_sign_in_address(setup: Setup) -> None:
    setup.microsoft.me = {"id": GRAPH_ID, "mail": None, "userPrincipalName": "alex@outlook.example"}
    setup.signed_in()
    assert setup.connection()["account"] == "alex@outlook.example"


def test_a_client_id_is_asked_for_and_a_key_is_refused(setup: Setup) -> None:
    r = setup.call("POST", "connector_connect", {})
    assert r.status_code == 400 and "Microsoft app registration" in r.json()["reason"]
    r = setup.call("POST", "connector_connect", {"key": "xoxp-nope"})
    assert r.status_code == 400 and "signing in with Microsoft" in r.json()["reason"]
    assert setup.opened == [] and setup.provider.seen == []


def test_a_sign_in_microsoft_will_not_exchange_fails_in_plain_words(setup: Setup) -> None:
    setup.microsoft.token_status = 400
    setup.connect({"client_id": APP})
    callback(setup.opened[0], state=state_of(setup.opened[0]), code="bad")
    flow = setup.settled()
    assert flow["state"] == "failed" and "http://localhost/callback" in flow.get("detail", "")
    assert setup.connection()["status"] == "disconnected"


def test_a_renewal_sends_the_scopes_and_no_secret(setup: Setup) -> None:
    setup.signed_in()
    vault = setup.connectors.vault
    vault.record("outlook").expires_at = "2000-01-01T00:00:00+00:00"
    status, _ = vault.request("outlook", "GET", f"{outlook.API}?$select=id")
    assert status == 200
    renewal = [
        s for s in setup.seen("login.microsoftonline.com") if s.form.get("grant_type") == "refresh_token"
    ]
    assert len(renewal) == 1 and "client_secret" not in renewal[0].form
    assert renewal[0].form["scope"] == "offline_access User.Read Mail.Read Mail.Send"


def test_a_grant_graph_turns_away_asks_to_sign_in_again(setup: Setup) -> None:
    setup.signed_in()
    setup.microsoft.graph_status = 401
    with pytest.raises(NeedsReauth):
        setup.connectors.vault.request("outlook", "GET", outlook.API)
    found = setup.connection()
    assert found["status"] == "needs_sign_in" and found["problem"] == "Microsoft asked you to sign in again."


def test_disconnect_destroys_what_is_kept_and_dials_nothing(setup: Setup) -> None:
    setup.signed_in()
    before = len(setup.provider.seen)
    r = setup.call("POST", "connector_disconnect")
    assert r.status_code == 200 and r.json()["status"] == "disconnected"
    assert len(setup.provider.seen) == before, "Microsoft has no revoke door; nothing is dialled"
    assert not setup.connectors.vault.client_kept("outlook")


# -- the tools over Graph -----------------------------------------------------------------------------


def outlook_service(tmp_path: Path, microsoft: Microsoft) -> Any:
    vault = vault_over(tmp_path / "c", FakeProvider(script=microsoft))
    vault._admit(vault.specs["outlook"], ACCESS, refresh=REFRESH, expires_in=3600, client=(APP, ""))
    vault.set_writes("outlook", True)
    return services_for(vault)["outlook"]


def test_a_reply_goes_through_reply_with_the_key_and_a_first_message_through_send_mail(
    tmp_path: Path,
) -> None:
    microsoft = Microsoft()
    service = outlook_service(tmp_path, microsoft)
    reply = {
        "to": ["Lumen Vale <lumen@vale.example>"],
        "subject": "Re: Feature on Friday?",
        "body": "Friday works.",
        "reply_to": "AAMkTheirs=",
        "idempotency_key": KEY,
    }
    result = service.send_for_twin(reply)
    assert result.ok and result.data == {}, "Graph answers 202 and names no message"
    first = service.send_for_twin({**{k: v for k, v in reply.items() if k != "reply_to"}, "subject": "Hello"})
    assert first.ok
    sent_reply, sent_first = microsoft.sent
    assert sent_reply["how"] == "reply" and sent_reply["to"] == "AAMkTheirs="
    assert sent_reply["comment"] == "Friday works."
    assert sent_reply["message"]["toRecipients"] == [{"emailAddress": {"address": "lumen@vale.example"}}]
    assert sent_reply["message"]["singleValueExtendedProperties"] == [
        {"id": outlook.KEY_PROPERTY, "value": KEY}
    ]
    assert "subject" not in sent_reply["message"], "a reply keeps the conversation's own subject"
    assert sent_first["how"] == "new" and sent_first["saveToSentItems"] is True
    assert sent_first["message"]["body"] == {"contentType": "Text", "content": "Friday works."}
    assert sent_first["message"]["singleValueExtendedProperties"][0]["value"] == KEY


def test_a_conversation_reads_oldest_first_with_the_key_a_twin_carried(tmp_path: Path) -> None:
    microsoft = Microsoft()
    microsoft.messages = [
        graph_message("m2", ME, "Friday works.", "2026-10-29T11:00:00Z", key=KEY),
        graph_message("m1", "lumen@vale.example", "Can we talk Friday?", "2026-10-29T10:00:00Z"),
    ]
    service = outlook_service(tmp_path, microsoft)
    first, second = service.read_thread("CONV1=")
    assert (first.id, first.sender, first.text) == ("m1", "Lumen <lumen@vale.example>", "Can we talk Friday?")
    assert (second.id, second.key, second.message_id) == ("m2", KEY, "<m2@outlook.example>")
    assert service.find_sent(KEY, "lumen@vale.example") == {"id": "m2", "thread_id": "CONV1="}
    assert service.find_sent("tw" + "f" * 30, "lumen@vale.example") is None


def test_a_send_whose_answer_never_came_is_outcome_unknown_and_a_refusal_is_not(tmp_path: Path) -> None:
    microsoft = Microsoft()
    service = outlook_service(tmp_path, microsoft)
    body = {"to": ["lumen@vale.example"], "subject": "Hi", "body": "Hello", "idempotency_key": KEY}
    microsoft.graph_status = 503
    assert service.send_for_twin(body).error == "outcome_unknown"
    microsoft.graph_status = 400
    refused = service.send_for_twin(body)
    assert not refused.ok and refused.error == "engine_error" and "answered 400" in refused.output


def test_writes_off_and_a_second_address_in_one_item_send_nothing(tmp_path: Path) -> None:
    microsoft = Microsoft()
    service = outlook_service(tmp_path, microsoft)
    two = service.send_for_twin({"to": ["a@x.example, b@y.example"], "subject": "Hi", "body": "Hello"})
    assert not two.ok and "not exactly one address" in two.output
    service.vault.set_writes("outlook", False)
    off = service.send_for_twin({"to": ["a@x.example"], "subject": "Hi", "body": "Hello"})
    assert not off.ok and "switched off" in off.output
    assert microsoft.sent == []

"""A twin's missions on Outlook and Slack (ADR 0097), under the one send rule and the send safety of
Gmail's (ADR 0009, ADR 0035, ADR 0056), against fakes of Microsoft Graph and Slack: a reply sent alone
in its conversation with its key and the fixed line; a first message held for the signature, its
Outlook conversation learned from Sent Items afterwards; a send nobody heard found again and never sent
twice (on Slack by its words when Slack kept no key); a draft signed after they wrote again set aside;
a rate limit that sends nothing and spends nothing; the samples, the recent conversations and the rules
per channel. Nothing reaches a network."""

from __future__ import annotations

import json
import time
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any
from urllib.parse import parse_qs, unquote, urlsplit

import pytest
from starlette.testclient import TestClient

from athena import contracts
from athena.app import Daemon
from athena.connectors.providers import outlook
from athena.contracts import Mission
from athena.twins import missions
from connectors_kit import conforms
from missions_kit import ASKED, FIRST, GOAL, REPLY, THEM, MissionEngine, MissionWorld, engine, live_twin
from twins_kit import ACCOUNT

__all__ = ["engine"]


ROUTE = contracts.ROUTES
CONV = "AAQkADconv01="
ME_SLACK, THEM_SLACK, DM = "U0ALEX01", "U0LUMEN1", "D0LUMEN1"
SLACK_KEY = "xoxp-1111-2222-3333-test0123456789"
NEW = "new.person@example.org"


def _iso(when: float) -> str:
    return datetime.fromtimestamp(when, UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


class ChannelWorld(MissionWorld):
    """A MissionWorld whose Outlook and Slack are fakes too. `lost` makes a send go through and then
    answer 503 (it went; nobody heard); `send_status` answers every send; `keep_metadata` is whether
    Slack keeps a message's metadata."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.mail: dict[str, list[dict[str, Any]]] = {}  # Outlook conversation -> Graph messages
        self.mailed: list[dict[str, Any]] = []  # every Outlook send as Graph took it
        self.chats: dict[str, list[dict[str, Any]]] = {DM: []}  # Slack conversation -> newest first
        self.posted: list[dict[str, Any]] = []
        self.keep_metadata = True
        self.rate_limited = False
        self.started = time.time() - 3600

    def answer(self, method: str, address: str, headers: Mapping[str, str], body: bytes | None) -> Any:
        host = urlsplit(address).hostname
        if host == "graph.microsoft.com":
            return self._graph(method, address, body)
        if host == "slack.com":
            return self._slack(method, address, body)
        return super().answer(method, address, headers, body)

    # -- Outlook --------------------------------------------------------------------------------------

    def graph_message(
        self, conv: str, mid: str, sender: str, text: str, when: str, key: str = ""
    ) -> dict[str, Any]:
        found: dict[str, Any] = {
            "id": mid,
            "conversationId": conv,
            "subject": "Feature on Friday?",
            "from": {"emailAddress": {"name": "Lumen Vale" if sender == THEM else "Alex", "address": sender}},
            "toRecipients": [{"emailAddress": {"address": ACCOUNT if sender == THEM else THEM}}],
            "receivedDateTime": when,
            "internetMessageId": f"<{mid}@outlook.example>",
            "body": {"contentType": "text", "content": text},
            "bodyPreview": text[:100],
        }
        if key:
            found["singleValueExtendedProperties"] = [{"id": outlook.KEY_PROPERTY, "value": key}]
        return found

    def asked_mail(self) -> None:
        self.mail[CONV] = [
            self.graph_message(CONV, "AAMk1=", ACCOUNT, FIRST, "2026-10-29T09:00:00Z"),
            self.graph_message(CONV, "AAMk2=", THEM, ASKED, "2026-10-29T10:00:00Z"),
        ]

    def they_mail(self, conv: str, text: str) -> None:
        self.mail[conv].append(
            self.graph_message(conv, f"AAMkThem{len(self.mail[conv])}=", THEM, text, _iso(time.time()))
        )

    def _graph(self, method: str, address: str, body: bytes | None) -> Any:
        parts = urlsplit(address)
        path, query = parts.path, parse_qs(parts.query)
        if path == "/v1.0/me":
            return 200, {"id": "00000000-0000-0000-0000-00000000a1e7", "mail": ACCOUNT}
        if method == "POST" and (path == "/v1.0/me/sendMail" or path.endswith("/reply")):
            if self.send_status >= 300:
                return self.send_status, {"error": {"code": "ErrorSendAsDenied"}}
            payload = json.loads(body or b"{}")
            message = payload["message"]
            key = message["singleValueExtendedProperties"][0]["value"]
            if path.endswith("/reply"):
                answered = unquote(path.split("/")[-2])
                conv = next(c for c, msgs in self.mail.items() if any(m["id"] == answered for m in msgs))
                text = payload["comment"]
            else:
                conv, text = f"AAQkNew{len(self.mailed)}=", message["body"]["content"]
            to = message["toRecipients"][0]["emailAddress"]["address"]
            sent = self.graph_message(
                conv, f"AAMkSent{len(self.mailed)}=", ACCOUNT, text, _iso(time.time()), key
            )
            sent["toRecipients"] = [{"emailAddress": {"address": to}}]
            self.mail.setdefault(conv, []).append(sent)
            self.mailed.append({"path": path, **payload})
            return (503, {"error": {"code": "ServiceUnavailable"}}) if self.lost else (202, b"")
        if path == "/v1.0/me/messages" and "$filter" in query:
            wanted = query["$filter"][0].split("'")[1]
            return 200, {"value": list(self.mail.get(wanted, []))}
        if path == "/v1.0/me/messages":
            every = sorted(
                (m for msgs in self.mail.values() for m in msgs), key=lambda m: m["receivedDateTime"]
            )
            return 200, {"value": list(reversed(every))}
        if path == "/v1.0/me/mailFolders/sentitems/messages":
            mine = [
                m
                for msgs in self.mail.values()
                for m in msgs
                if m["from"]["emailAddress"]["address"] == ACCOUNT
            ]
            if "$filter" in query:
                key = query["$filter"][0].rsplit("'", 2)[-2]
                hits = [
                    m
                    for m in mine
                    if any(p["value"] == key for p in m.get("singleValueExtendedProperties", []))
                ]
                return 200, {"value": hits[:1]}
            return 200, {"value": list(reversed(mine))}
        if path.startswith("/v1.0/me/messages/"):
            mid = unquote(path.rsplit("/", 1)[-1])
            found = next((m for msgs in self.mail.values() for m in msgs if m["id"] == mid), None)
            return (200, found) if found else (404, {"error": {"code": "ErrorItemNotFound"}})
        return 404, {"error": {"code": "ErrorInvalidUrl"}}

    # -- Slack ----------------------------------------------------------------------------------------

    def asked_chat(self) -> None:
        self.chats[DM] = [
            {"type": "message", "user": THEM_SLACK, "text": ASKED, "ts": f"{self.started + 60:.6f}"},
            {"type": "message", "user": ME_SLACK, "text": FIRST, "ts": f"{self.started:.6f}"},
        ]

    def they_chat(self, text: str) -> None:
        self.chats[DM].insert(
            0, {"type": "message", "user": THEM_SLACK, "text": text, "ts": f"{time.time():.6f}"}
        )

    def _slack(self, method: str, address: str, body: bytes | None) -> Any:
        parts = urlsplit(address)
        name = parts.path.removeprefix("/api/")
        query = {k: v[0] for k, v in parse_qs(parts.query).items()}
        if name == "auth.test":
            return 200, {
                "ok": True,
                "user": "alex",
                "user_id": ME_SLACK,
                "team": "Low Tide",
                "team_id": "T01",
            }
        if name == "users.info":
            return 200, {"ok": True, "user": {"id": query["user"], "real_name": "Lumen Vale"}}
        if name == "users.lookupByEmail":
            if query["email"] != NEW:
                return 200, {"ok": False, "error": "users_not_found"}
            return 200, {"ok": True, "user": {"id": "U0NEW001", "real_name": "New Person"}}
        if name == "conversations.open":
            self.chats.setdefault("D0NEW001", [])
            return 200, {"ok": True, "channel": {"id": "D0NEW001"}}
        if name in ("conversations.history", "conversations.replies"):
            found = self.chats.get(query["channel"])
            if found is None:
                return 200, {"ok": False, "error": "channel_not_found"}
            return 200, {"ok": True, "messages": list(found)}
        if name == "users.conversations":
            return 200, {"ok": True, "channels": [{"id": cid} for cid in self.chats]}
        if name == "search.messages":
            matches = [
                {"ts": m["ts"], "text": m["text"], "channel": {"id": cid, "is_im": True}}
                for cid, msgs in self.chats.items()
                for m in msgs
                if m.get("user") == ME_SLACK
            ]
            return 200, {"ok": True, "messages": {"matches": matches}}
        if name == "chat.postMessage":
            if self.rate_limited:
                return 429, {"ok": False, "error": "ratelimited"}, {"Retry-After": "30"}
            if self.send_status >= 300:
                return 200, {"ok": False, "error": "not_in_channel"}
            payload = json.loads(body or b"{}")
            ts = f"{time.time():.6f}"
            message: dict[str, Any] = {"type": "message", "user": ME_SLACK, "text": payload["text"], "ts": ts}
            if self.keep_metadata and "metadata" in payload:
                message["metadata"] = payload["metadata"]
            self.chats.setdefault(payload["channel"], []).insert(0, message)
            self.posted.append(payload)
            if self.lost:
                return 503, {"ok": False, "error": "internal_error"}
            return 200, {"ok": True, "channel": payload["channel"], "ts": ts}
        return 200, {"ok": False, "error": "unknown_method"}

    # -- the twin -------------------------------------------------------------------------------------

    def connect_line(self, kind: str) -> None:
        """Connects Outlook (as its sign-in would) or Slack (its pasted token) on the fake."""
        vault = self.daemon.connectors.vault
        if kind == "outlook":
            vault._admit(
                vault.specs["outlook"],
                "EwB_test_access",
                refresh="M.R3_r",
                expires_in=3600,
                client=("app", ""),
            )
        else:
            vault.connect_token("slack", SLACK_KEY)

    def speak_on(self, twin_id: str, kind: str) -> None:
        """Connects the line and adds it to the twin's channels: the piece the setup would ink, then
        first messages on Assist and replies on Auto at 80, signed as the setup signs Gmail's."""
        self.connect_line(kind)
        sketch = self.daemon.twins.sketch(twin_id)
        gmail = next(n for n in sketch["nodes"] if str(n["kind"]) == "gmail")
        sketch["nodes"].append({**gmail, "id": f"p_{kind}", "kind": kind, "label": kind.title()})  # type: ignore[typeddict-item]
        self.daemon.twins.put(twin_id, sketch=sketch)
        self.post(
            twin_id,
            "twin_autonomy",
            {
                "channel": kind,
                "autonomy": "auto",
                "bar": 80,
                "split": {"first_message": "assist", "reply": "auto"},
            },
        )


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> ChannelWorld:
    return ChannelWorld(daemon, client)


def start(world: ChannelWorld, twin_id: str, thread: str, channel: str, status: int = 201) -> dict[str, Any]:
    body = {"thread": thread, "goal": GOAL, "channel": channel}
    r = world.client.post(ROUTE["twin_missions"].format(id=twin_id), json=body)
    assert r.status_code == status, r.text
    return r.json()  # type: ignore[no-any-return]


def get(world: ChannelWorld, twin_id: str, mission_id: str) -> Mission:
    r = world.client.get(ROUTE["twin_mission"].format(id=twin_id, mid=mission_id))
    assert r.status_code == 200, r.text
    return r.json()  # type: ignore[no-any-return]


def waiting(world: ChannelWorld) -> list[dict[str, Any]]:
    return world.client.get(ROUTE["cards"], params={"state": "waiting"}).json()["cards"]  # type: ignore[no-any-return]


def sign(world: ChannelWorld, card_id: str, status: int = 200) -> dict[str, Any]:
    r = world.client.post(ROUTE["decision"].format(card_id=card_id), json={"verdict": "approve"})
    assert r.status_code == status, r.text
    return r.json()  # type: ignore[no-any-return]


def grant(world: ChannelWorld, twin_id: str, kind: str) -> dict[str, Any]:
    return dict(next(c for c in world.get(twin_id)["channels"] if c["kind"] == kind)["grant"])


def receipts(daemon: Daemon, action: str) -> list[dict[str, Any]]:
    found = daemon.receipts.page(None, 200)["receipts"]
    return [dict(r) for r in reversed(found) if r["action"] == action]


# --- Outlook ------------------------------------------------------------------------------------------


def test_an_outlook_reply_goes_alone_through_reply_with_its_key_and_the_fixed_line(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    world.speak_on(twin_id, "outlook")
    world.asked_mail()
    left = grant(world, twin_id, "outlook")["left"]
    mission = start(world, twin_id, CONV, "outlook")
    conforms(mission, Mission)
    assert mission["channel"] == "outlook" and mission["with"] == "Lumen Vale"
    (sent,) = world.mailed
    assert unquote(sent["path"]) == "/v1.0/me/messages/AAMk2=/reply", "a reply answers the message it read"
    assert sent["comment"] == missions.disclosed(REPLY)
    key = sent["message"]["singleValueExtendedProperties"][0]["value"]
    assert key.startswith("tw") and world.sent == [], "nothing went through Gmail"
    assert grant(world, twin_id, "outlook")["left"] == left - 1
    (receipt,) = receipts(daemon, "outlook.send_mail")
    assert receipt["outcome"] == "ok" and receipt["summary"].startswith("Outlook: send mail")
    # Graph named no message: the next check knows its own by the key, makes no second turn of it,
    # and waits for them.
    missions.run(daemon, engine, twin_id, mission["id"])
    assert missions.run(daemon, engine, twin_id, mission["id"]) is False
    assert [t["side"] for t in get(world, twin_id, mission["id"])["turns"]] == ["twin", "other", "twin"]
    assert len(world.mailed) == 1


def test_a_first_outlook_message_waits_and_signed_its_conversation_is_learned_from_sent_items(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    world.speak_on(twin_id, "outlook")
    engine.draft = {"text": FIRST, "subject": "Glass Harbor on Friday", "confidence": 95, "risks": []}
    mission = start(world, twin_id, THEM, "outlook")
    (card,) = waiting(world)
    assert card["action"] == "twin_send" and card["args"]["channel"] == "outlook"
    assert card["args"]["subject"] == "Glass Harbor on Friday" and world.mailed == []
    drafts = world.get(twin_id)["waiting"]
    assert [d["channel"] for d in drafts] == ["outlook"]
    assert sign(world, card["id"])["state"] == "approved"
    (sent,) = world.mailed
    assert sent["path"] == "/v1.0/me/sendMail" and sent["message"]["subject"] == "Glass Harbor on Friday"
    assert sent["message"]["body"]["content"] == FIRST, "a signed message is the person's: no fixed line"
    # Graph named no conversation; the next check finds it in Sent Items by its key, then reads replies.
    conv = next(iter(c for c in world.mail if c.startswith("AAQkNew")))
    world.they_mail(conv, ASKED)
    engine.draft = {"text": REPLY, "confidence": 91, "risks": []}
    assert missions.run(daemon, engine, twin_id, mission["id"]) is True
    assert [s["path"] for s in world.mailed][1].endswith("/reply")
    turns = get(world, twin_id, mission["id"])["turns"]
    assert [t["side"] for t in turns] == ["twin", "other", "twin"]


def test_an_outlook_send_nobody_heard_is_found_in_sent_items_and_never_sent_again(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    world.speak_on(twin_id, "outlook")
    world.asked_mail()
    world.lost = True
    mission = start(world, twin_id, CONV, "outlook")
    assert get(world, twin_id, mission["id"])["note"] == missions.UNCONFIRMED_NOTE.replace(
        "Gmail", "Outlook"
    ).replace("your Sent mail", "your Sent Items")
    world.lost = False
    assert missions.run(daemon, engine, twin_id, mission["id"]) is True
    assert len(world.mailed) == 1, "found by its key: never sent twice"
    note = get(world, twin_id, mission["id"])["note"]
    assert "Outlook had sent its message after all" in note and "Sent Items" in note
    assert [r["outcome"] for r in receipts(daemon, "outlook.send_mail")] == ["unknown", "ok"]


def test_an_outlook_draft_signed_after_they_wrote_again_is_set_aside(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    world.speak_on(twin_id, "outlook")
    world.asked_mail()
    engine.draft = {"text": REPLY, "confidence": 40, "risks": []}
    start(world, twin_id, CONV, "outlook")
    (card,) = waiting(world)
    world.they_mail(CONV, "Actually, could we do Saturday instead?")
    aside = sign(world, card["id"])
    assert aside["state"] == "superseded" and "Lumen Vale wrote again since the draft" in aside["outcome"]
    assert world.mailed == []


# --- Slack --------------------------------------------------------------------------------------------


def test_a_slack_reply_goes_alone_into_its_conversation_with_its_key_and_the_fixed_line_last(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    world.speak_on(twin_id, "slack")
    world.asked_chat()
    left = grant(world, twin_id, "slack")["left"]
    mission = start(world, twin_id, DM, "slack")
    assert mission["with"] == "Lumen Vale" and mission["channel"] == "slack"
    (posted,) = world.posted
    assert posted["channel"] == DM and "thread_ts" not in posted
    assert posted["text"] == f"{REPLY}\n\n{missions.DISCLOSURE}", "a chat message ends with the line"
    assert posted["metadata"]["event_payload"]["key"].startswith("tw")
    assert grant(world, twin_id, "slack")["left"] == left - 1
    (receipt,) = receipts(daemon, "slack.send_message")
    assert receipt["summary"] == "Slack: send message (to Lumen Vale)"
    assert missions.run(daemon, engine, twin_id, mission["id"]) is False
    assert len(world.posted) == 1


def test_a_slack_send_nobody_heard_is_found_by_its_words_when_slack_kept_no_key(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    world.speak_on(twin_id, "slack")
    world.asked_chat()
    world.keep_metadata, world.lost = False, True
    mission = start(world, twin_id, DM, "slack")
    assert "Slack did not confirm its message" in get(world, twin_id, mission["id"])["note"]
    world.lost = False
    assert missions.run(daemon, engine, twin_id, mission["id"]) is True
    assert len(world.posted) == 1, "found by its words since the try: never sent twice"
    assert "Slack had sent its message after all" in get(world, twin_id, mission["id"])["note"]


def test_a_slack_send_not_found_is_never_sent_again_on_its_own(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    world.speak_on(twin_id, "slack")
    world.asked_chat()
    world.lost = True
    mission = start(world, twin_id, DM, "slack")
    world.lost = False
    world.chats[DM] = [m for m in world.chats[DM] if m.get("user") != ME_SLACK or m["text"] == FIRST]
    assert missions.run(daemon, engine, twin_id, mission["id"]) is True
    assert len(world.posted) == 1, "not found is not proof: it waits for the person"
    (card,) = waiting(world)
    assert card["args"]["resend"] is True and card["args"]["channel"] == "slack"
    assert card["label"].startswith("Send again to Lumen Vale?")


def test_a_rate_limited_slack_send_sends_nothing_spends_nothing_and_hands_it_back(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    world.speak_on(twin_id, "slack")
    world.asked_chat()
    world.rate_limited = True
    left = grant(world, twin_id, "slack")["left"]
    mission = start(world, twin_id, DM, "slack")
    after = get(world, twin_id, mission["id"])
    assert after["state"] == "handed_back" and after["note"].startswith("It wrote its message but Slack")
    assert world.posted == [] and grant(world, twin_id, "slack")["left"] == left
    assert len([s for s in world.provider.seen if s.path == "/api/chat.postMessage"]) == 1, "never retried"


def test_a_slack_message_to_someone_new_opens_the_direct_conversation_and_waits(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    world.speak_on(twin_id, "slack")
    engine.draft = {"text": FIRST, "confidence": 95, "risks": []}
    mission = start(world, twin_id, NEW, "slack")
    assert mission["with"] == "New Person"
    (card,) = waiting(world)
    assert card["args"]["to"] == "D0NEW001" and card["args"]["subject"] == ""
    assert card["args"]["kind"] == "first_message" and world.posted == []
    assert sign(world, card["id"])["outcome"] == "Sent to New Person."
    (posted,) = world.posted
    assert posted["channel"] == "D0NEW001" and posted["text"] == FIRST
    start(world, twin_id, "nobody@example.org", "slack", status=400)


# --- the slips and rules per channel ------------------------------------------------------------------


def test_the_recent_conversations_and_the_samples_name_their_channel(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    world.speak_on(twin_id, "slack")
    world.speak_on(twin_id, "outlook")
    world.asked_chat()
    world.asked_mail()
    r = world.client.get(ROUTE["twin_threads"].format(id=twin_id), params={"channel": "slack"})
    assert r.status_code == 200, r.text
    (thread,) = [t for t in r.json()["threads"] if t["id"] == DM]
    assert thread["with"] == "Lumen Vale" and thread["theirs_last"] is True
    r = world.client.get(ROUTE["twin_threads"].format(id=twin_id), params={"channel": "outlook"})
    (mail,) = r.json()["threads"]
    assert mail["id"] == CONV and mail["subject"] == "Feature on Friday?"
    bad = world.client.get(ROUTE["twin_threads"].format(id=twin_id), params={"channel": "whatsapp"})
    assert bad.status_code == 400

    from athena.twins import panels

    panels.list_samples(daemon, twin_id)
    samples = world.get(twin_id)["samples"]
    by_channel = {s.get("channel", "gmail") for s in samples}
    assert by_channel == {"gmail", "outlook", "slack"}
    slack_one = next(s for s in samples if s.get("channel") == "slack")
    assert slack_one["subject"] == "Slack message" and slack_one["to"] == "A direct message"


def test_rules_hold_on_outlook_and_on_slack_topics_only(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    world.speak_on(twin_id, "slack")
    world.speak_on(twin_id, "outlook")
    world.post(twin_id, "twin_rules", {"channel": "outlook", "to": ["@vale.example"]})
    world.post(twin_id, "twin_rules", {"channel": "slack", "topics": ["the feature"]})
    refused = world.post(twin_id, "twin_rules", {"channel": "slack", "to": ["ann@x.example"]}, status=400)
    assert "name topics, not people" in refused["reason"]
    channels = {c["kind"]: c for c in world.get(twin_id)["channels"]}
    assert channels["outlook"]["rules"] == [{"to": ["@vale.example"]}]
    assert channels["slack"]["rules"] == [{"topics": ["the feature"]}]
    # A Slack draft off the topic waits, whatever its confidence.
    world.asked_chat()
    engine.draft = {"text": "Sure, see you then.", "confidence": 99, "risks": []}
    start(world, twin_id, DM, "slack")
    (card,) = waiting(world)
    assert card["args"]["reason"] == "off_topic" and world.posted == []


# --- a line the person adds ---------------------------------------------------------------------------


def test_a_person_adds_slack_to_a_live_twin_and_what_they_sent_there_is_listed_beside_gmail(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    before = world.get(twin_id)["samples"]
    picked = {s["id"] for s in before if s["picked"]}
    world.connect_line("slack")
    world.asked_chat()
    twin = world.post(twin_id, "twin_channels", {"kind": "slack"})
    slack_channel = next(c for c in twin["channels"] if c["kind"] == "slack")
    assert slack_channel["autonomy"] == "assist" and slack_channel["status"] == "connected"
    assert daemon.connectors.connection("slack")["writes"] is True  # a live twin's line writes
    (piece,) = [p for p in twin["pieces"] if p["place"] == "channels" and p["label"] == "Slack"]
    assert piece["origin"] == "you" and piece["confirmed"] is True
    lines = {s.get("channel", "gmail") for s in twin["samples"]}
    assert lines == {"gmail", "slack"}
    assert {s["id"] for s in twin["samples"] if s["picked"]} == picked  # Gmail's picks stand
    # Read again: the same messages, no second piece, Slack's own pick kept.
    slack_ids = [s["id"] for s in twin["samples"] if s.get("channel") == "slack"]
    rows = daemon.twins.rows("samples", twin_id)  # as picking it would leave it (no learning here)
    for row in rows:
        row["picked"] = row["picked"] or row["id"] == slack_ids[0]
    daemon.twins.replace("samples", twin_id, str(daemon.twins.row(twin_id)["space_id"]), rows)
    again = world.post(twin_id, "twin_channels", {"kind": "slack"})
    assert [s["id"] for s in again["samples"] if s.get("channel") == "slack"] == slack_ids
    assert next(s for s in again["samples"] if s["id"] == slack_ids[0])["picked"] is True
    assert len([p for p in again["pieces"] if p["label"] == "Slack"]) == 1
    # Its rules hold at once: the channel is there to hold them.
    world.post(twin_id, "twin_rules", {"channel": "slack", "topics": ["the feature"]})


def test_a_line_not_connected_whatsapp_or_notion_is_refused_and_nothing_changes(
    world: ChannelWorld, engine: MissionEngine
) -> None:
    twin_id = live_twin(world, engine)
    before = world.get(twin_id)
    refused = world.post(twin_id, "twin_channels", {"kind": "outlook"}, status=400)
    assert refused["reason"] == "connect Outlook first"
    refused = world.post(twin_id, "twin_channels", {"kind": "whatsapp"}, status=400)
    assert "drop the chat in" in refused["reason"]
    world.post(twin_id, "twin_channels", {"kind": "notion"}, status=400)
    after = world.get(twin_id)
    assert after["channels"] == before["channels"] and after["samples"] == before["samples"]
    assert after["pieces"] == before["pieces"]


def test_a_line_whose_messages_cannot_be_read_changes_nothing(
    world: ChannelWorld, engine: MissionEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    from athena.twins import panels, reach

    twin_id = live_twin(world, engine)
    world.connect_line("outlook")
    before = world.get(twin_id)

    def unreachable(*_a: Any, **_k: Any) -> Any:
        raise reach.Unreachable("Outlook did not answer. Try again in a moment.")

    monkeypatch.setattr(panels.reach, "sent_on", unreachable)
    refused = world.post(twin_id, "twin_channels", {"kind": "outlook"}, status=400)
    assert refused["reason"].startswith("Outlook could not be read, so nothing changed")
    after = world.get(twin_id)
    assert [c["kind"] for c in after["channels"]] == [c["kind"] for c in before["channels"]]
    assert after["pieces"] == before["pieces"] and after["samples"] == before["samples"]


# --- what they sent, seen before it is read (ADR 0111) -------------------------------------------------


@pytest.mark.parametrize("line", ["gmail", "outlook", "slack"])
def test_what_the_person_sent_last_is_shown_with_no_twin_and_nothing_of_it_is_kept(
    world: ChannelWorld, engine: MissionEngine, daemon: Daemon, line: str
) -> None:
    if line == "gmail":
        world.connect_gmail()
    else:
        world.connect_line(line)
        world.asked_mail() if line == "outlook" else world.asked_chat()
    r = world.client.get(ROUTE["sent_messages"], params={"channel": line})
    assert r.status_code == 200, r.text
    found = r.json()
    conforms(found, contracts.SentMessages)
    assert found["channel"] == line and found["messages"]
    for message in found["messages"]:
        assert message["words"] > 0 and message["excerpt"] and message["picked"] is False
        assert "earlier message the person did not write" not in message["excerpt"]
    assert world.client.get(ROUTE["twins"]).json()["twins"] == []  # no twin was made for it
    tables = [r["name"] for r in daemon.store.query("SELECT name FROM sqlite_master WHERE type = 'table'")]
    stored = " ".join(str(dict(r)) for t in tables for r in daemon.store.query(f"SELECT * FROM {t}"))
    assert all(m["excerpt"][:30] not in stored for m in found["messages"])
    assert daemon.ledger.page(10)["rows"] == []  # and no engine read it


def test_a_mail_handed_on_without_a_word_is_not_among_what_they_wrote(world: ChannelWorld) -> None:
    world.connect_line("outlook")
    world.asked_mail()
    empty = world.graph_message(
        CONV,
        "AAMk3=",
        ACCOUNT,
        f"{'_' * 32}\r\nFrom: Jana <jana@example.com>\r\nSubject: The scan\r\n\r\nSecret.",
        "2026-10-29T11:00:00Z",
    )
    world.mail[CONV].append(empty)
    r = world.client.get(ROUTE["sent_messages"], params={"channel": "outlook"})
    assert [m["id"] for m in r.json()["messages"]] == ["AAMk1="] and "Secret" not in r.text


@pytest.mark.parametrize(
    ("channel", "says"),
    [
        (None, "ask for what you sent on Gmail, Outlook or Slack"),
        ("notion", "ask for what you sent on Gmail, Outlook or Slack"),
        ("whatsapp", "ask for what you sent on Gmail, Outlook or Slack"),
        ("slack", "Slack is not connected."),
    ],
)
def test_only_a_connected_account_that_sends_shows_what_was_sent(
    world: ChannelWorld, channel: str | None, says: str
) -> None:
    r = world.client.get(ROUTE["sent_messages"], params={"channel": channel} if channel else {})
    assert r.status_code == 400 and r.json()["reason"] == says

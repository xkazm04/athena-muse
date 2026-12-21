"""WhatsApp, learned from an exported chat (ADR 0097): an export read the ways phones write it, kept once
the person says which name is theirs, its own messages offered as samples; a mission on it drafts the
next message and every draft waits for the person to copy it and send it themselves (`by_hand`), never
sent from here; a fresh export brings their answer in without a second turn for what the person sent;
a draft signed after the chat moved on is set aside; Auto is refused. Nothing reaches a network."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import contracts
from athena.app import Daemon
from athena.contracts import ChatImport, Mission, Sample, TwinChannel
from athena.twins import chats, missions
from athena.twins.decide import DraftFacts, decide
from connectors_kit import conforms
from missions_kit import ASKED, FIRST, GOAL, REPLY, MissionEngine, MissionWorld, live_twin, use

ROUTE = contracts.ROUTES
ME, THEM = "Alex Rivera", "Lumen Vale"

ANDROID = f"""29/10/2026, 09:58 - Messages and calls are end-to-end encrypted.
29/10/2026, 10:00 - {ME}: {FIRST}
29/10/2026, 10:05 - {THEM}: {ASKED}
29/10/2026, 10:06 - {THEM}: <Media omitted>
"""
IOS = f"""\u200e[10/29/26, 2:15:03 PM] {ME}: Hi Lumen,
it would be great to talk on Friday.
[10/29/26, 2:16:10 PM] {THEM}: \u200eimage omitted
[10/29/26, 2:17:00 PM] {THEM}: Ok! Friday works.
"""


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def drop_in(world: MissionWorld, twin_id: str, text: str, me: str | None = ME, status: int = 200) -> Any:
    body: dict[str, Any] = {"text": text}
    if me is not None:
        body["me"] = me
    r = world.client.post(ROUTE["twin_import"].format(id=twin_id), json=body)
    assert r.status_code == status, r.text
    if status == 200:
        conforms(r.json(), ChatImport)
    return r.json()


def waiting(world: MissionWorld) -> list[dict[str, Any]]:
    return world.client.get(ROUTE["cards"], params={"state": "waiting"}).json()["cards"]  # type: ignore[no-any-return]


def sign(world: MissionWorld, card_id: str) -> dict[str, Any]:
    r = world.client.post(ROUTE["decision"].format(card_id=card_id), json={"verdict": "approve"})
    assert r.status_code == 200, r.text
    return r.json()  # type: ignore[no-any-return]


def mission_of(world: MissionWorld, twin_id: str, mission_id: str) -> Mission:
    r = world.client.get(ROUTE["twin_mission"].format(id=twin_id, mid=mission_id))
    assert r.status_code == 200, r.text
    return r.json()  # type: ignore[no-any-return]


# --- reading an export --------------------------------------------------------------------------------


def test_an_android_export_reads_its_messages_and_drops_whatsapps_own_lines() -> None:
    found = chats.read(ANDROID)
    assert found == [
        ("2026-10-29T10:00:00", ME, FIRST),
        ("2026-10-29T10:05:00", THEM, ASKED),
    ]


def test_an_ios_export_with_the_month_first_and_a_12_hour_clock_keeps_a_message_over_two_lines() -> None:
    found = chats.read(IOS)
    assert found == [
        ("2026-10-29T14:15:03", ME, "Hi Lumen,\nit would be great to talk on Friday."),
        ("2026-10-29T14:17:00", THEM, "Ok! Friday works."),
    ]


def test_anything_else_does_not_read_as_a_chat() -> None:
    assert chats.read("Dear Lumen,\nhere is my letter.\n") == []
    assert chats.chat_id([THEM]) == chats.chat_id([THEM.upper()]), "the same people make the same chat"


# --- dropping a chat in -------------------------------------------------------------------------------


def test_a_chat_is_kept_once_the_person_says_which_name_is_theirs(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    asked = drop_in(world, twin_id, ANDROID, me=None)
    assert asked == {"names": [ME, THEM], "messages": 2}
    assert daemon.twins.one("channels", twin_id, "whatsapp") is None, "nothing is kept until they say"
    kept = drop_in(world, twin_id, ANDROID)
    assert kept["chat"] == chats.chat_id([THEM]) and kept["samples"] == 1
    detail = world.get(twin_id)
    whatsapp: TwinChannel = next(c for c in detail["channels"] if c["kind"] == "whatsapp")
    assert whatsapp["status"] == "connected" and whatsapp["account"] == "1 exported chat"
    assert whatsapp["autonomy"] == "assist"
    (sample,) = [s for s in detail["samples"] if s.get("channel") == "whatsapp"]
    conforms(sample, Sample)
    assert sample["to"] == f"WhatsApp: {THEM}" and "text" not in sample and sample["suggest"] is True
    assert world.provider.seen == [] or all("whatsapp" not in s.url for s in world.provider.seen)
    # The same chat dropped in again lands on the same chat; a name that is not in it is refused.
    assert drop_in(world, twin_id, ANDROID)["chat"] == kept["chat"]
    assert len(world.get(twin_id)["channels"]) == len(detail["channels"])
    drop_in(world, twin_id, ANDROID, me="Someone Else", status=400)
    drop_in(world, twin_id, "not a chat at all", status=400)
    drop_in(world, twin_id, "x" * (contracts.IMPORT_MAX + 1), status=400)


def test_whatsapp_never_goes_alone_and_auto_is_refused(world: MissionWorld, engine: MissionEngine) -> None:
    twin_id = live_twin(world, engine)
    drop_in(world, twin_id, ANDROID)
    body = {"channel": "whatsapp", "autonomy": "auto", "bar": 80}
    refused = world.post(twin_id, "twin_autonomy", body, status=400)
    assert "always yours to send" in refused["reason"]
    world.post(twin_id, "twin_autonomy", {**body, "autonomy": "review"})
    channel: TwinChannel = {
        "kind": "whatsapp",
        "account": "",
        "status": "connected",
        "autonomy": "auto",
        "bar": 50,
    }
    facts = DraftFacts(kind="reply", confidence=99, risks=())
    assert decide(channel, facts, twin_live=True, now=datetime.now(UTC)) == ("waits", "by_hand")


# --- a mission on a chat ------------------------------------------------------------------------------


def test_a_mission_on_a_chat_drafts_and_the_person_sends_it_themselves(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    chat = drop_in(world, twin_id, ANDROID)["chat"]
    r = world.client.post(
        ROUTE["twin_missions"].format(id=twin_id), json={"thread": chat, "goal": GOAL, "channel": "whatsapp"}
    )
    assert r.status_code == 201, r.text
    mission = r.json()
    assert mission["with"] == THEM and [t["side"] for t in mission["turns"]] == ["twin", "other", "twin"]
    (card,) = waiting(world)
    assert card["args"]["reason"] == "by_hand" and card["args"]["channel"] == "whatsapp"
    assert card["label"] == f"Copy a reply to {THEM} and send it yourself in WhatsApp"
    assert card["args"]["text"] == REPLY, "the person's own words: no fixed line"
    before = len(world.provider.seen)
    signed = sign(world, card["id"])
    assert signed["state"] == "approved" and signed["outcome"] == missions.BY_HAND_SIGN
    assert len(world.provider.seen) == before, "nothing left this computer"
    newest = daemon.receipts.page(None, 200)["receipts"][0]
    assert (newest["action"], newest["outcome"], newest["actor"]) == ("twin_send", "ok", "person")
    assert not [r for r in daemon.receipts.page(None, 200)["receipts"] if r["action"].startswith("whatsapp")]
    after = mission_of(world, twin_id, mission["id"])
    assert after["note"].startswith("You send it yourself in WhatsApp")

    # A fresh export: the message the person sent by hand, then their answer. One new turn: theirs.
    engine.draft = {"text": "Great, see you Friday then.", "confidence": 90, "risks": []}
    fresh = ANDROID + f"29/10/2026, 11:00 - {ME}: {REPLY}\n29/10/2026, 11:30 - {THEM}: Deal, Friday it is.\n"
    drop_in(world, twin_id, fresh)
    turns = mission_of(world, twin_id, mission["id"])["turns"]
    assert [t["side"] for t in turns] == ["twin", "other", "twin", "other", "twin"]
    (card,) = waiting(world)
    assert card["args"]["text"] == "Great, see you Friday then."


def test_a_draft_signed_after_a_fresh_export_moved_the_chat_on_is_set_aside(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    chat = drop_in(world, twin_id, ANDROID)["chat"]
    mission_id = missions.create(daemon, twin_id, {"thread": chat, "goal": GOAL, "channel": "whatsapp"})
    missions.run(daemon, engine, twin_id, mission_id)
    (card,) = waiting(world)
    moved = ANDROID + f"29/10/2026, 11:30 - {THEM}: Actually, could we do Saturday instead?\n"
    daemon.twins.put(twin_id, state="paused")  # so the drop-in does not draft again before the signature
    drop_in(world, twin_id, moved)
    daemon.twins.put(twin_id, state="live")
    aside = sign(world, card["id"])
    assert aside["state"] == "superseded" and f"{THEM} wrote again since the draft" in aside["outcome"]


def test_a_mission_names_a_chat_that_was_dropped_in(world: MissionWorld, engine: MissionEngine) -> None:
    twin_id = live_twin(world, engine)
    body = {"thread": "wa000000000000", "goal": GOAL, "channel": "whatsapp"}
    r = world.client.post(ROUTE["twin_missions"].format(id=twin_id), json=body)
    assert r.status_code == 400
    drop_in(world, twin_id, ANDROID)
    r = world.client.post(
        ROUTE["twin_missions"].format(id=twin_id), json={**body, "thread": "lumen@vale.example"}
    )
    assert r.status_code == 400 and "no address" in r.json()["reason"]
    r = world.client.get(ROUTE["twin_threads"].format(id=twin_id), params={"channel": "whatsapp"})
    (thread,) = r.json()["threads"]
    assert thread["with"] == THEM and thread["theirs_last"] is True

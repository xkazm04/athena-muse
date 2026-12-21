"""Checked again at send time (ADR 0035), on the fake Gmail: a signed draft goes only while the twin is
live, with the words filed or the person's edit, to the same address, while nobody wrote since the
message it answers, and in reply to that message. Otherwise it is refused (the card waits) or set aside
(`superseded`) and the poller drafts again. A send whose answer never came keeps its idempotency key
pending: the next try looks for it in the thread and in Sent mail first, signed or automatic, and never
sends it twice. The same signature twice answers the recorded card."""

from __future__ import annotations

import base64
import email
import json
from email import policy
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.connectors.providers import gmail
from athena.contracts import Card
from athena.errors import ApiError
from athena.gate import SetAside
from athena.twins import missions
from missions_kit import (
    ASKED,
    REPLY,
    THEM,
    THREAD,
    MissionEngine,
    MissionWorld,
    live_twin,
    mine,
    theirs,
    use,
)
from test_twin_missions import asked_thread, get, sign, start, waiting

NEW_PERSON = "new.person@example.org"


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def held(
    world: MissionWorld, engine: MissionEngine, thread: str = THREAD
) -> tuple[str, dict[str, Any], dict[str, Any]]:
    """A live twin whose draft waits as a card (below the bar on a reply, Assist on a first message)."""
    twin_id = live_twin(world, engine)
    if thread == THREAD:
        asked_thread(world)
        engine.draft = {**engine.draft, "confidence": 70}
    else:
        engine.draft = {**engine.draft, "subject": "Your track 'Glass Harbor'"}
    mission = start(world, twin_id, thread)
    (card,) = waiting(world)
    return twin_id, mission, card


def card_args(daemon: Daemon, card_id: str, **changes: Any) -> None:
    """Rewrites a card's args in the store, as an older build or another writer could have left them."""
    args = {**daemon.gate.get(card_id)["args"], **changes}
    daemon.store.run("UPDATE cards SET args = ? WHERE id = ?", (json.dumps(args), card_id))


# --- bound at hold time --------------------------------------------------------------------------------


def test_a_held_draft_is_bound_to_its_words_and_the_message_it_answers(
    world: MissionWorld, engine: MissionEngine
) -> None:
    _, mission, card = held(world, engine)
    args = card["args"]
    assert args["bound"] == {
        "sha": missions.digest(REPLY),
        "count": 2,
        "answered": "m2",
        "answered_mid": "<m2@mail.example>",
    }
    assert args["idempotency_key"] == missions.send_key(mission["id"], args["turn"], args["draft"])
    sign(world, card["id"])
    (sent,) = world.sent
    assert sent["in_reply_to"] == "<m2@mail.example>"
    assert sent["key"] == args["idempotency_key"]
    assert sent["message_id"] == f"<{args['idempotency_key']}@athena.invalid>"


# --- set aside when the conversation moved on ------------------------------------------------------------


def test_a_draft_signed_after_they_wrote_again_is_set_aside_and_drafted_anew(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id, mission, card = held(world, engine)
    world.they_write(THREAD, "Actually, could we do Saturday instead?")
    aside = sign(world, card["id"])
    assert aside["state"] == "superseded" and "resolved" in aside
    assert aside["outcome"] == (
        "Not sent: Lumen Vale wrote again since the draft. "
        "It drafts again from the conversation as it is now."
    )
    assert world.sent == [] and waiting(world) == []
    after = get(world, twin_id, mission["id"])
    assert [t["side"] for t in after["turns"]] == ["twin", "other"]  # the set-aside draft is gone
    assert after["state"] == "open" and "was not sent" in after["note"]
    assert sign(world, card["id"]) == aside  # the same signature again: the recorded card
    r = world.client.post(f"/decisions/{card['id']}", json={"verdict": "decline"})
    assert r.status_code == 400 and r.json()["reason"] == "already decided"

    # the poller drafts again, answering the newest message
    assert missions.run(daemon, engine, twin_id, mission["id"]) is True
    (again,) = waiting(world)
    assert again["args"]["bound"]["answered"] == "them2" and again["args"]["answers"].startswith("Actually")
    sign(world, again["id"])
    (sent,) = world.sent
    assert sent["in_reply_to"] == "<them2@mail.example>"


def test_writing_in_the_conversation_yourself_sets_the_draft_aside_and_nothing_follows(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id, mission, card = held(world, engine)
    world.threads[THREAD].append(mine("m3", "I'll answer this one myself."))
    aside = sign(world, card["id"])
    assert aside["state"] == "superseded" and "You wrote in this conversation" in aside["outcome"]
    assert world.sent == []
    calls = list(engine.calls)
    missions.run(daemon, engine, twin_id, mission["id"])
    assert engine.calls == calls and waiting(world) == []  # the person spoke last: nothing to draft


def test_a_changed_address_sets_the_draft_aside(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id, mission, card = held(world, engine)
    row = daemon.twins.one("missions", twin_id, mission["id"])
    assert row is not None
    row["_to"] = "someone.else@example.org"
    daemon.twins.save("missions", twin_id, daemon.twins.row(twin_id)["space_id"], mission["id"], row)
    aside = sign(world, card["id"])
    assert aside["state"] == "superseded" and "The address it writes to changed" in aside["outcome"]
    assert world.sent == []


# --- refused: the card waits ------------------------------------------------------------------------------


def test_a_paused_twin_sends_nothing_even_signed(world: MissionWorld, engine: MissionEngine) -> None:
    twin_id, _, card = held(world, engine)
    world.post(twin_id, "twin_pause")
    refused = sign(world, card["id"], status=400)
    assert refused["reason"] == missions.PAUSED_SIGN
    assert world.sent == [] and [c["id"] for c in waiting(world)] == [card["id"]]
    world.post(twin_id, "twin_golive")
    assert sign(world, card["id"])["state"] == "approved" and len(world.sent) == 1


def test_words_changed_outside_an_edit_are_never_sent(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    _, _, card = held(world, engine)
    card_args(daemon, card["id"], text="Yes, it's exclusive, and I'll pay you $500.")
    refused = sign(world, card["id"], status=400)
    assert "changed after it was filed" in refused["reason"]
    assert world.sent == [] and daemon.gate.get(card["id"])["state"] == "waiting"
    # the person's own edit is theirs to send
    card_args(daemon, card["id"], text=REPLY)
    assert sign(world, card["id"], "My own words, then.")["state"] == "approved"
    assert world.sent[0]["text"] == "My own words, then."


def test_a_conversation_that_cannot_be_read_again_sends_nothing(
    world: MissionWorld, engine: MissionEngine
) -> None:
    _, _, card = held(world, engine)
    world.threads.pop(THREAD)
    refused = sign(world, card["id"], status=400)
    assert "checks the conversation before it sends" in refused["reason"] and world.sent == []


def test_a_card_filed_before_binding_answers_the_message_the_mission_answered(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    _, mission, card = held(world, engine)
    args = {
        k: v for k, v in daemon.gate.get(card["id"])["args"].items() if k not in ("bound", "idempotency_key")
    }
    daemon.store.run("UPDATE cards SET args = ? WHERE id = ?", (json.dumps(args), card["id"]))
    signed = sign(world, card["id"])
    key = signed["args"]["idempotency_key"]
    assert key == missions.send_key(mission["id"], args["turn"], card["id"])  # given one at signing
    (sent,) = world.sent
    assert sent["in_reply_to"] == "<m2@mail.example>" and sent["key"] == key


# --- a send whose answer never came -----------------------------------------------------------------------


@pytest.mark.parametrize("rewrites", [False, True])
@pytest.mark.parametrize("thread", [THREAD, NEW_PERSON])
def test_a_signed_send_that_went_unconfirmed_is_found_and_never_sent_twice(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon, thread: str, rewrites: bool
) -> None:
    twin_id, mission, card = held(world, engine, thread)
    world.lost, world.rewrites_ids = True, rewrites
    refused = sign(world, card["id"], status=400)
    assert refused["reason"] == missions.UNCONFIRMED_SIGN
    assert len(world.sent) == 1  # it went; nobody heard
    back = daemon.gate.get(card["id"])
    key = back["args"]["idempotency_key"]
    assert back["state"] == "waiting" and back["args"]["pending"]["key"] == key
    assert back["args"]["pending"]["sha"] == missions.digest(back["args"]["text"])

    world.lost = False
    found = sign(world, card["id"])
    assert found["state"] == "approved" and found["outcome"] == missions.FOUND_SIGN
    assert len(world.sent) == 1
    after = get(world, twin_id, mission["id"])
    assert "draft" not in after["turns"][-1] and after["turns"][-1]["text"] == world.sent[0]["text"]
    if thread == NEW_PERSON:  # the conversation it started is the one it lives on from now
        assert after["thread"] == world.sent[0]["thread_id"]
    assert missions.run(daemon, engine, twin_id, mission["id"]) is False  # its own message is known
    assert len(world.sent) == 1


def test_a_found_send_says_when_the_words_that_went_are_not_the_ones_signed_last(
    world: MissionWorld, engine: MissionEngine
) -> None:
    _, _, card = held(world, engine)
    world.lost = True
    sign(world, card["id"], status=400)
    world.lost = False
    found = sign(world, card["id"], "Different words this time.")
    assert found["outcome"] == f"{missions.FOUND_SIGN} The words that went are the ones you signed first."
    assert [s["text"] for s in world.sent] == [REPLY]


def test_a_signed_send_that_did_not_go_is_sent_once_with_the_same_key_when_the_person_asks_again(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    _, _, card = held(world, engine)
    world.send_status = 503  # no answer, and it did not go
    sign(world, card["id"], status=400)
    assert world.sent == []
    world.send_status = 200
    assert sign(world, card["id"], status=400)["reason"] == missions.NOT_FOUND_SIGN  # it only looks
    assert world.sent == []
    assert sign(world, card["id"])["outcome"] == f"Sent to {THEM}."  # the person asked again
    (sent,) = world.sent
    assert sent["key"] == card["args"]["idempotency_key"]


def test_when_sent_mail_cannot_be_asked_nothing_is_sent(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    _, _, card = held(world, engine, NEW_PERSON)  # no thread to look in: only Sent mail can say
    world.lost = True
    sign(world, card["id"], status=400)
    world.lost, world.search_status = False, 500
    refused = sign(world, card["id"], status=400)
    assert "your Sent mail could not be checked" in refused["reason"]
    assert len(world.sent) == 1 and daemon.gate.get(card["id"])["state"] == "waiting"


# --- automatic sends: the same rule ----------------------------------------------------------------------


def test_an_automatic_send_that_went_unconfirmed_is_found_before_anything_else(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    world.lost = True
    mission = start(world, twin_id)
    assert len(world.sent) == 1 and mission["state"] == "open"
    assert mission["note"] == missions.UNCONFIRMED_NOTE
    assert [t["side"] for t in mission["turns"]] == ["twin", "other"]  # not shown as sent yet
    world.lost = False
    assert missions.run(daemon, engine, twin_id, mission["id"]) is True
    after = get(world, twin_id, mission["id"])
    assert after["note"].endswith(missions.FOUND_NOTE)
    alone = after["turns"][-1]
    assert (alone["decision"], alone["text"]) == ("sent_alone", missions.disclosed(REPLY))
    assert len(after["turns"]) == 3
    assert engine.calls == ["judge", "draft"] and len(world.sent) == 1
    assert missions.run(daemon, engine, twin_id, mission["id"]) is False


def test_an_automatic_send_that_did_not_go_waits_for_the_person_with_the_same_key(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    world.send_status = 503
    mission = start(world, twin_id)
    key = daemon.twins.one("missions", twin_id, mission["id"])["_pending"]["key"]  # type: ignore[index]
    assert world.sent == []
    world.send_status = 200
    assert missions.run(daemon, engine, twin_id, mission["id"]) is True
    assert world.sent == []  # not in Sent mail is not proof it did not go (ADR 0056)
    (card,) = waiting(world)
    assert card["args"]["resend"] is True and card["args"]["idempotency_key"] == key
    assert get(world, twin_id, mission["id"])["turns"][-1]["decision"] == "waits"
    sign(world, card["id"])  # it looks first, then sends what the person asked to send again
    (sent,) = world.sent
    assert sent["key"] == key and sent["in_reply_to"] == "<m2@mail.example>"
    assert engine.calls == ["judge", "draft"]  # the same message, not a new draft


def test_an_unconfirmed_automatic_send_is_dropped_when_they_wrote_again(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    world.send_status = 503
    mission = start(world, twin_id)
    world.they_write(THREAD, "Hello? Still there?")
    world.send_status = 200
    assert missions.run(daemon, engine, twin_id, mission["id"]) is True
    (sent,) = world.sent  # a fresh draft answering the newest message, never the stale one
    assert sent["in_reply_to"] == "<them2@mail.example>"
    assert engine.calls == ["judge", "draft", "judge", "draft"]


def test_an_unconfirmed_automatic_send_waits_and_a_paused_twin_sends_it_only_once_live(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    world.send_status = 503
    mission = start(world, twin_id)
    key = daemon.twins.one("missions", twin_id, mission["id"])["_pending"]["key"]  # type: ignore[index]
    world.post(twin_id, "twin_pause")
    world.send_status = 200
    assert missions.run(daemon, engine, twin_id, mission["id"]) is True
    assert world.sent == []
    (card,) = waiting(world)
    assert card["args"]["reason"] == "risk" and missions.MAY_HAVE_GONE in card["args"]["risks"]
    assert card["args"]["pending"]["key"] == key
    assert card["args"]["idempotency_key"] == key and card["args"]["answers"] == ASKED
    assert sign(world, card["id"], status=400)["reason"] == missions.PAUSED_SIGN
    world.post(twin_id, "twin_golive")
    sign(world, card["id"])
    (sent,) = world.sent
    assert sent["key"] == key


# --- the gate ----------------------------------------------------------------------------------------------


def test_an_executor_that_sets_a_card_aside_ends_it_superseded_and_nothing_ran(daemon: Daemon) -> None:
    ran: list[str] = []

    def executor(c: Card) -> str:
        ran.append(c["id"])
        raise SetAside("Not sent: they wrote again.")

    daemon.gate.set_executor(executor)
    card: Card = daemon.gate.file("", "twin_send", {"text": "the draft", "to": "a@b.example"}, "Send it")
    aside = daemon.gate.resolve(card["id"], "approve")
    assert (aside["state"], aside["outcome"]) == ("superseded", "Not sent: they wrote again.")
    assert daemon.gate.resolve(card["id"], "approve") == aside
    with pytest.raises(ApiError, match="already decided"):
        daemon.gate.resolve(card["id"], "decline")
    assert daemon.gate.list("waiting") == [] and ran == [card["id"]]


# --- the provider ---------------------------------------------------------------------------------------


def test_a_keyed_send_carries_its_key_twice_and_a_bad_key_is_refused() -> None:
    body = gmail.build_send_body(to=[THEM], subject="Hi", body="Hello.", key="tw0123456789abcdef")
    raw = base64.urlsafe_b64decode(body["raw"] + "=" * (-len(body["raw"]) % 4))
    sent = email.message_from_bytes(raw, policy=policy.default)
    assert sent["Message-ID"] == "<tw0123456789abcdef@athena.invalid>"
    assert sent["X-Athena-Key"] == "tw0123456789abcdef"
    for bad in ("short", "has space in it", "<tw0123456789>", "a" * 65, "tw0123\r\nBcc: x@y.z"):
        with pytest.raises(gmail.SubjectRefused):
            gmail.build_send_body(to=[THEM], subject="Hi", body="Hello.", key=bad)


def test_find_sent_asks_by_message_id_then_by_the_key_header() -> None:
    asked: list[str] = []
    key = "tw0123456789abcdef"

    def by_id(method: str, url: str, body: Any) -> tuple[int, Any]:
        asked.append(url)
        return 200, {"messages": [{"id": "abc123", "threadId": "th1"}]}

    assert gmail.find_sent(by_id, key, THEM) == (200, {"id": "abc123", "thread_id": "th1"})
    assert "rfc822msgid%3A%3Ctw0123456789abcdef%40athena.invalid%3E" in asked[0] and len(asked) == 1

    def by_header(method: str, url: str, body: Any) -> tuple[int, Any]:
        asked.append(url)
        if "rfc822msgid" in url:
            return 200, {"resultSizeEstimate": 0}
        if "/messages?" in url:
            return 200, {
                "messages": [{"id": "aaa111", "threadId": "th1"}, {"id": "bbb222", "threadId": "th2"}]
            }
        mine = url.split("/messages/")[1].startswith("bbb222")
        headers = [{"name": "X-Athena-Key", "value": key if mine else "tw-someone-else"}]
        return 200, {"id": "x", "threadId": "th2" if mine else "th1", "payload": {"headers": headers}}

    asked.clear()
    assert gmail.find_sent(by_header, key, THEM) == (200, {"id": "bbb222", "thread_id": "th2"})
    assert len(asked) == 4

    def failing(method: str, url: str, body: Any) -> tuple[int, Any]:
        return 500, {}

    assert gmail.find_sent(failing, key, THEM) == (500, None)


def test_their_new_message_is_their_own_words_not_a_send_of_ours() -> None:
    # a message of theirs that quotes our key header is still not ours unless its id or key matches
    message = gmail.parse_thread({"messages": [theirs("x1", "Hello")]})[0]
    assert message.key == "" and missions.in_thread([message], "tw0123456789abcdef") is None

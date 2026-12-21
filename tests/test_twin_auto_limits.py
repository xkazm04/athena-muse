"""Limited automatic replies, disclosed (ADR 0036), on the fake Gmail and Notion: Auto is a signed limit
(a time and a number of messages, bounded, with defaults) and every message sent alone spends one; a
channel stored with Auto before limits reads as Review until Auto is set again; a message sent alone
carries a fixed line naming the person's assistant, a signed one carries none; a request for a human
hands the conversation back before anything is drafted; the twin's voice never denies being an
assistant."""

from __future__ import annotations

import threading
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import contracts
from athena.app import Daemon
from athena.contracts import AUTO_HOURS_MAX, AUTO_SENDS_MAX
from athena.twins import grants, missions, view
from athena.twins.human import asks_for_human
from athena.twins.voice import compile_voice
from missions_kit import FIRST, REPLY, THREAD, MissionEngine, MissionWorld, live_twin, mine, theirs, use
from test_twin_missions import asked_thread, get, sign, start, waiting

GMAIL = {
    "channel": "gmail",
    "autonomy": "auto",
    "bar": 80,
    "split": {"first_message": "assist", "reply": "auto"},
}


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def gmail_channel(world: MissionWorld, twin_id: str) -> dict[str, Any]:
    return next(c for c in world.get(twin_id)["channels"] if c["kind"] == "gmail")  # type: ignore[no-any-return]


# --- a request for a human --------------------------------------------------------------------------------

ASKS = [
    "Can I talk to a real person please?",
    "I'd like to speak with a human.",
    "Is this a bot?",
    "Wait, are you an AI?",
    "Are you real?",
    "r u a bot lol",
    "Am I talking to a machine here?",
    "Was this written by ChatGPT?",
    "Is this an automated reply?",
    "HUMAN",
    "  a real person  ",
    "Is there a human reading this?",
    "I'd rather hear from you directly.",
    "Could I speak to you personally about it?",
    "Ich möchte mit einem Menschen sprechen.",
    "Bist du ein Bot?",
    "Je voudrais parler à un humain.",
    "Êtes-vous un robot ?",
    "¿Puedo hablar con una persona real?",
    "¿Eres un bot?",
    "Chci mluvit s člověkem.",
    "Jsi robot?",
]
NOT_ASKS = [
    "Sounds great! What would I get out of it?",
    "I'm a real fan of your work.",
    "Talk to you soon!",
    "The bot on our site is great, by the way.",
    "We need a person to carry the boxes on Friday.",
    "Is it ready by Friday?",
    "Are you free on Saturday?",
    "Please write to a person in our accounts team.",
    "Ich habe mit einem Mitarbeiter gesprochen.",
    "Je dois parler à quelqu'un de l'équipe.",
    "",
]


@pytest.mark.parametrize("text", ASKS)
def test_a_request_for_a_human_is_found_in_code(text: str) -> None:
    assert asks_for_human(text) is not None, text


@pytest.mark.parametrize("text", NOT_ASKS)
def test_an_ordinary_message_is_not_a_request_for_a_human(text: str) -> None:
    assert asks_for_human(text) is None, text


def test_a_request_for_a_human_hands_the_conversation_back_before_any_draft(
    world: MissionWorld, engine: MissionEngine
) -> None:
    twin_id = live_twin(world, engine)
    world.threads[THREAD] = [
        mine("m1", FIRST),
        theirs("m2", "Hang on, is this a bot? I'd like to talk to a person."),
    ]
    mission = start(world, twin_id)
    assert engine.calls == []  # no judgement, no draft
    assert mission["state"] == "handed_back"
    assert mission["note"] == (
        "Lumen Vale asked to talk to a person, so it handed this back to you and wrote nothing. "
        "Answer them yourself."
    )
    assert waiting(world) == [] and world.sent == []
    assert [t["side"] for t in mission["turns"]] == ["twin", "other"]


def test_the_voice_never_denies_being_an_assistant(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    voice = compile_voice(daemon, twin_id)
    assert "never claim to be" not in voice
    assert "never deny it" in voice and "the person's assistant is writing on their behalf" in voice


# --- the signed limit -------------------------------------------------------------------------------------


def test_auto_is_set_with_a_bounded_limit_and_the_defaults_are_bounded(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)  # its setup set Gmail replies and Notion on Auto, no limit named
    gmail = gmail_channel(world, twin_id)
    granted = datetime.fromisoformat(gmail["grant"]["granted"].replace("Z", "+00:00"))
    until = datetime.fromisoformat(gmail["grant"]["until"].replace("Z", "+00:00"))
    assert until - granted == timedelta(hours=24)
    assert (gmail["grant"]["sends"], gmail["grant"]["left"]) == (10, 10)  # the rehearsal spent none

    world.post(twin_id, "twin_autonomy", {**GMAIL, "hours": 2, "sends": 3})
    gmail = gmail_channel(world, twin_id)
    assert (gmail["grant"]["sends"], gmail["grant"]["left"]) == (3, 3)
    piece = next(p for p in world.get(twin_id)["pieces"] if p["id"] == "a-gmail-reply")
    assert piece["detail"].endswith("up to 3 messages in 2 hours, then it asks you again")

    for bad in (
        {"hours": 0},
        {"hours": AUTO_HOURS_MAX + 1},
        {"sends": 0},
        {"sends": AUTO_SENDS_MAX + 1},
        {"hours": True},
        {"sends": "10"},
    ):
        refused = world.post(twin_id, "twin_autonomy", {**GMAIL, **bad}, status=400)
        assert "Auto" in refused["reason"], bad
    assert gmail_channel(world, twin_id)["grant"]["sends"] == 3  # a refused change changes nothing

    world.post(
        twin_id,
        "twin_autonomy",
        {"channel": "gmail", "autonomy": "assist", "bar": 80, "hours": 5},
        status=400,
    )
    world.post(twin_id, "twin_autonomy", {"channel": "gmail", "autonomy": "assist", "bar": 80})
    assert "grant" not in gmail_channel(world, twin_id)


def test_every_message_sent_alone_spends_one_and_then_it_waits(
    world: MissionWorld, engine: MissionEngine
) -> None:
    twin_id = live_twin(world, engine)
    world.post(twin_id, "twin_autonomy", {**GMAIL, "sends": 1})
    asked_thread(world)
    mission = start(world, twin_id)
    assert mission["turns"][-1]["decision"] == "sent_alone" and len(world.sent) == 1
    assert gmail_channel(world, twin_id)["grant"]["left"] == 0

    world.they_write(THREAD, "Great, which time on Friday?")
    assert missions.run(world.daemon, engine, twin_id, mission["id"]) is True
    held = get(world, twin_id, mission["id"])["turns"][-1]
    assert (held["decision"], held["reason"]) == ("waits", "auto_used_up")
    (card,) = waiting(world)
    assert card["args"]["reason"] == "auto_used_up" and len(world.sent) == 1
    assert missions.DISCLOSURE not in card["args"]["text"]  # a signed message is the person's own
    sign(world, card["id"])
    assert world.sent[-1]["text"] == REPLY

    world.post(twin_id, "twin_autonomy", {**GMAIL, "sends": 2})  # signed again: a new limit
    assert gmail_channel(world, twin_id)["grant"]["left"] == 2


def test_auto_past_its_time_waits(
    world: MissionWorld, engine: MissionEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    twin_id = live_twin(world, engine)
    later = datetime.now(UTC) + timedelta(hours=25)
    monkeypatch.setattr(missions, "clock_now", lambda: later)
    asked_thread(world)
    mission = start(world, twin_id)
    held = mission["turns"][-1]
    assert (held["decision"], held["reason"]) == ("waits", "auto_expired") and world.sent == []
    assert gmail_channel(world, twin_id)["grant"]["left"] == 10


def test_a_refused_send_gives_its_send_back_and_an_unknown_one_spends_it_once(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    world.send_status = 400
    refused = start(world, twin_id)
    assert refused["state"] == "handed_back" and gmail_channel(world, twin_id)["grant"]["left"] == 10

    world.threads["th0000beef"] = list(world.threads[THREAD])
    world.send_status = 503
    unknown = start(world, twin_id, "th0000beef")
    assert gmail_channel(world, twin_id)["grant"]["left"] == 9  # it may have gone: it counts
    world.send_status = 200
    assert missions.run(daemon, engine, twin_id, unknown["id"]) is True
    assert world.sent == []  # not found is not proof it did not go: the person is asked (ADR 0056)
    (card,) = waiting(world)
    sign(world, card["id"])  # the person's decision: it looks first, then sends it again
    assert len(world.sent) == 1 and gmail_channel(world, twin_id)["grant"]["left"] == 9  # once


def test_a_message_sent_alone_says_the_persons_assistant_sent_it(
    world: MissionWorld, engine: MissionEngine
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    start(world, twin_id)
    (sent,) = world.sent
    assert sent["text"] == f"{REPLY}\n\n-- \n{missions.DISCLOSURE}"
    assert missions.disclosed(sent["text"]) == sent["text"]  # once only
    long = "x" * contracts.TEXT_MAX
    assert len(missions.disclosed(long)) == contracts.TEXT_MAX and missions.disclosed(long).endswith(
        missions.DISCLOSURE
    )


def test_a_note_filed_alone_spends_one_of_notions_limit(world: MissionWorld, engine: MissionEngine) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    engine.judge = {"state": "resolved", "note": "They said yes.", "confidence": 90}
    mission = start(world, twin_id)
    assert mission["filed"]["where"] == "Notion: Partnership offer"
    notion = next(c for c in world.get(twin_id)["channels"] if c["kind"] == "notion")
    assert notion["grant"]["left"] == notion["grant"]["sends"] - 1


def test_auto_stored_before_limits_reads_as_review_until_it_is_set_again(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    space_id = daemon.twins.row(twin_id)["space_id"]
    for kind in ("gmail", "notion"):  # as an older build stored them: Auto with no limit
        row = daemon.twins.one("channels", twin_id, kind)
        assert row is not None
        daemon.twins.save(
            "channels", twin_id, space_id, kind, {k: v for k, v in row.items() if k not in ("id", "grant")}
        )
    gmail = gmail_channel(world, twin_id)
    assert gmail["split"] == {"first_message": "assist", "reply": "review"} and "grant" not in gmail
    notion = next(c for c in view.channels(daemon, twin_id) if c["kind"] == "notion")
    assert notion["autonomy"] == "review" and "grant" not in notion
    asked_thread(world)
    mission = start(world, twin_id)
    held = mission["turns"][-1]
    assert (held["decision"], held["reason"]) == ("waits", "review") and world.sent == []

    world.post(twin_id, "twin_autonomy", GMAIL)  # set again: a limit, and Auto stands
    assert gmail_channel(world, twin_id)["split"]["reply"] == "auto"


def test_two_missions_never_both_spend_the_last_send(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    world.post(twin_id, "twin_autonomy", {**GMAIL, "sends": 1})
    now = datetime.now(UTC)
    barrier = threading.Barrier(4)
    got: list[object] = []

    def spend() -> None:
        barrier.wait()
        got.append(grants.take(daemon, twin_id, "gmail", now))

    threads = [threading.Thread(target=spend) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(map(str, got)) == ["None", "auto_used_up", "auto_used_up", "auto_used_up"]
    grant = gmail_channel(world, twin_id)["grant"]
    grants.give_back(daemon, twin_id, "gmail", "2000-01-01T00:00:00Z")  # not this limit: kept
    assert gmail_channel(world, twin_id)["grant"]["left"] == 0
    grants.give_back(daemon, twin_id, "gmail", grant["granted"])
    grants.give_back(daemon, twin_id, "gmail", grant["granted"])  # never above what was signed
    assert gmail_channel(world, twin_id)["grant"]["left"] == 1

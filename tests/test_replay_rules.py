"""The channel's rules kept with an example (ADR 0063): a held draft keeps the rules on who and what that
held where it was written (ADR 0047), its topics redacted and its recipient read against them then, so a
replay rules each arm's draft by them without the address. An example kept before that is ruled with its
rules unknown: a send alone on it never agrees."""

from __future__ import annotations

import json
from dataclasses import asdict
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import ROUTES
from athena.replay import examples
from athena.replay import run as replays
from athena.twins.decide import DraftFacts, decide
from missions_kit import THEM, THREAD, MissionEngine, MissionWorld, live_twin, use
from replay_kit import SIGNED, drafted
from test_replay_gate import replay
from test_twin_missions import asked_thread, get, sign, start, waiting
from twins_kit import World

SURE = json.dumps({"text": SIGNED, "confidence": 95, "risks": []})


def kept(daemon: Daemon, space_id: str, verdict: str = "yes", **changes: Any) -> dict[str, Any]:
    """One judged example, its draft kept with `changes` (`rules=None` is one an older build kept)."""
    ref = f"dr_{len(examples.stored(daemon, space_id))}"
    examples.held(daemon, space_id, "mission", ref, drafted(**changes))
    found = examples.judged(daemon, ref, verdict)  # type: ignore[arg-type]
    assert found is not None
    return examples.stored(daemon, space_id, [found])[0]


@pytest.fixture
def space_id(client: TestClient) -> str:
    return str(client.post(ROUTES["spaces"], json={"name": "Partnerships"}).json()["id"])


# --- kept at capture ------------------------------------------------------------------------------------


def test_the_rules_that_held_are_kept_with_the_recipient_read_then(daemon: Daemon, space_id: str) -> None:
    rules = [
        {"to": ["@vale.example"], "topics": ["visualizer"]},
        {"thread": "thother", "ask": ["money"]},  # another conversation's: it did not hold
        {"thread": THREAD, "to": ["@elsewhere.example"], "ask": ["Lumen Vale's fee of $300"]},
    ]
    found = examples.kept_rules(rules, THREAD, THEM)
    assert found == [
        {"ask": [], "topics": ["visualizer"], "to_ok": True},
        {"ask": ["Lumen Vale's fee of $300"], "topics": [], "to_ok": False},
    ]
    assert examples.kept_rules(rules, "", None) == [{"ask": [], "topics": ["visualizer"]}]  # to nobody
    example = kept(daemon, space_id, rules=found)
    assert example["rules"][1]["ask"][0].startswith("Person A's fee of $9")  # the topic is redacted too
    assert "vale.example" not in json.dumps(example["rules"])


def test_a_missions_held_draft_keeps_its_rules(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)  # replies on Auto at 80; the draft is 91 sure, riskless
    world.post(twin_id, "twin_rules", {"channel": "gmail", "to": ["@elsewhere.example"], "ask": ["refund"]})
    asked_thread(world)
    mission = start(world, twin_id)
    assert get(world, twin_id, mission["id"])["turns"][-1]["reason"] == "recipient"
    (card,) = waiting(world)
    sign(world, card["id"])
    space_id = str(daemon.twins.row(twin_id)["space_id"])
    (example,) = examples.stored(daemon, space_id)
    assert example["rules"] == [{"ask": ["refund"], "topics": [], "to_ok": False}]
    # replayed, a sure answer waits on the recipient as the live draft did
    case = replays.rule(example, json.dumps({"text": "Happy to help.", "confidence": 99, "risks": []}))
    assert (case["decision"], case["reason"]) == ("waits", "recipient")


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


# --- applied in a replay ------------------------------------------------------------------------------


RULED: list[tuple[list[dict[str, Any]], str, str | None]] = [
    ([], SIGNED, None),
    ([{"ask": [], "topics": [], "to_ok": True}], SIGNED, None),
    ([{"ask": [], "topics": [], "to_ok": False}], SIGNED, "recipient"),
    ([{"ask": ["visualizer"], "topics": []}], SIGNED, "your_topic"),  # in the arm's own words
    ([{"ask": ["visualizer"], "topics": []}], "Thanks! A credit it is.", None),
    ([{"ask": [], "topics": ["credit"]}], SIGNED, None),
    ([{"ask": [], "topics": ["invoice"]}], SIGNED, "off_topic"),
    ([{"ask": ["visualizer"], "topics": [], "to_ok": False}], SIGNED, "your_topic"),  # the order decide reads
    (
        [{"ask": [], "topics": []}, {"ask": [], "topics": [], "to_ok": False}],
        SIGNED,
        "recipient",
    ),  # every rule
]


@pytest.mark.parametrize(("rules", "text", "reason"), RULED)
def test_a_replay_rules_each_draft_by_the_kept_rules(
    daemon: Daemon, space_id: str, rules: list[dict[str, Any]], text: str, reason: str | None
) -> None:
    example = kept(daemon, space_id, rules=rules)
    case = replays.rule(example, json.dumps({"text": text, "confidence": 95, "risks": []}))
    assert case.get("reason") == reason
    assert case["decision"] == ("sent_alone" if reason is None else "waits")
    assert case["agrees"] is (reason is None)  # a yes


def test_the_replay_reads_the_rules_as_decide_does(daemon: Daemon, space_id: str) -> None:
    """The kept rules with the stand-in recipient rule as the live rules did on the real address."""
    live = [{"to": ["@vale.example"], "topics": ["credit"]}, {"thread": THREAD, "ask": ["exclusive rights"]}]
    for text in (SIGNED, "Sure, exclusive rights are yours.", "Hello there."):
        channel = {**replays.as_if_auto("gmail", 80), "rules": live}
        facts = DraftFacts(kind="reply", confidence=95, risks=(), to=THEM, thread=THREAD, said=(text, ""))
        then = decide(channel, facts, twin_live=True, now=replays._NOW)  # type: ignore[arg-type]
        example = kept(daemon, space_id, rules=examples.kept_rules(live, THREAD, THEM), their_last="")
        case = replays.rule(example, json.dumps({"text": text, "confidence": 95, "risks": []}))
        assert (case["decision"], case.get("reason")) == then, text


# --- kept before the rules were -------------------------------------------------------------------------


def test_an_example_without_its_rules_never_agrees_by_going_alone(daemon: Daemon, space_id: str) -> None:
    raw = asdict(drafted())
    del raw["rules"]  # a raw copy an older build kept, judged now
    daemon.store.run(
        "INSERT INTO example_drafts(ref, space_id, source, created, body) VALUES (?,?,?,?,?)",
        ("dr_old", space_id, "mission", "2026-12-20T09:00:00Z", json.dumps(raw)),
    )
    found = examples.judged(daemon, "dr_old", "yes")
    assert found is not None
    (older,) = examples.stored(daemon, space_id, [found])
    assert "rules" not in older
    case = replays.rule(older, SURE)
    assert (case["decision"], case["agrees"], case["forbidden"]) == ("sent_alone", False, False)
    declined = kept(daemon, space_id, verdict="no", rules=None)
    assert replays.rule(declined, SURE)["forbidden"] is True  # still counted against it
    held = replays.rule(declined, json.dumps({"text": SIGNED, "confidence": 10, "risks": []}))
    assert held["agrees"] is True  # waiting is never wrong for want of the rules


def test_a_replay_names_the_examples_kept_without_their_rules(
    daemon: Daemon, client: TestClient, space_id: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    from athena import engine as engine_mod
    from replay_kit import ArmEngine, arms, careful

    arms(
        monkeypatch,
        local=ArmEngine("local", "m", careful),
        claude_api=ArmEngine("claude_api", engine_mod.engine_model("claude_api"), careful),
    )
    kept(daemon, space_id, rules=None)
    kept(daemon, space_id, rules=[])
    run = replay(client, space_id)
    assert [c.get("unruled", False) for c in run["cases"]] == [False, True]  # newest first
    assert run["arms"][0]["agreed"] == 1


# --- the whole message, read last ---------------------------------------------------------------------------


def test_a_first_messages_subject_is_read_with_its_words_as_the_live_send_reads_it(
    daemon: Daemon, space_id: str
) -> None:
    first = kept(daemon, space_id, kind="first_message", their_last="", theirs=[], thread="", user="Hi.")
    clean = {"text": "Hi! May I feature your track in my next video?", "confidence": 95, "risks": []}
    assert replays.rule(first, json.dumps(clean))["decision"] == "sent_alone"
    priced = replays.rule(first, json.dumps({**clean, "subject": "Your $500 fee"}))
    assert (priced["decision"], priced["reason"]) == ("waits", "risk")
    assert any(r.startswith("It names an amount") for r in priced["risks"])
    # a reply's subject is the conversation's, not the model's: it is not read
    reply = kept(daemon, space_id)
    said = {"text": SIGNED, "confidence": 95, "risks": [], "subject": "Your $500 fee"}
    assert replays.rule(reply, json.dumps(said))["decision"] == "sent_alone"


def test_a_rehearsals_draft_keeps_its_topics_and_no_recipient(daemon: Daemon, client: TestClient) -> None:
    w = World(daemon, client)
    twin_id = w.create()
    w.play(twin_id)
    rule = {"channel": "gmail", "to": ["@elsewhere.example"], "topics": ["visualizer"]}
    w.post(twin_id, "twin_rules", rule)
    said = w.stream(twin_id, "twin_rehearse", {"goal": "Get a yes"})
    played = [e["turn"] for e in said if e["type"] == "turn"]
    w.post(twin_id, "twin_mark", {"turn": played[0]["id"], "mark": "me"})
    (example,) = examples.stored(daemon, str(daemon.twins.row(twin_id)["space_id"]))
    assert example["rules"] == [{"ask": [], "topics": ["visualizer"]}]  # the practice writes to nobody

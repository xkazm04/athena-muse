"""Rules on who and what (ADR 0047): the pure reads as tables (a topic coming up, an address against a
rule, the rules that hold in a conversation, why a draft is outside them), their place in the send
rule, the route that sets them, and a mission's reply held or sent by them on the fake Gmail."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import BAR_DEFAULT, RULE_ITEMS_MAX, TWIN_RULES_MAX, TwinChannel, TwinRule, WaitReason
from athena.twins import missions
from athena.twins.decide import DraftFacts, Ruling, addressed, decide, holding, mentions, outside
from missions_kit import ASKED, REPLY, THEM, THREAD, MissionEngine, MissionWorld, live_twin, use
from test_twin_missions import asked_thread, get, start, waiting

NOW = datetime(2026, 12, 21, 9, 0, tzinfo=UTC)
GRANT = {"granted": "2026-12-21T08:00:00Z", "until": "2026-12-22T08:00:00Z", "sends": 10, "left": 10}


# --- a topic coming up --------------------------------------------------------------------------------

MENTIONS: list[tuple[str, tuple[str, ...], bool]] = [
    ("invoice", ("Here is the invoice.",), True),
    ("invoice", ("Both invoices are attached",), True),
    ("invoice", ("I invoiced you on Monday",), True),
    ("Invoice", ("INVOICE 42",), True),
    ("invoice", ("Send me the invoicing address",), True),
    ("invoice", ("an invoicer",), False),  # not one of the plain endings
    ("invoice", ("Here is the bill.",), False),
    ("contract renewal", ("The renewal of our contract is due",), True),  # any order
    ("contract renewal", ("The contract is fine",), False),  # every word must come up
    ("the terms of the contract", ("contract terms attached",), True),  # filler is not looked for
    ("the of", ("the of the of",), False),  # a topic of filler only never comes up
    ("price", ("pricing",), True),  # its silent e dropped before -ing
    ("price", ("priceless",), False),  # a different word, not an ending
    ("ship", ("It ships", "and more"), True),  # across the draft and their message
    ("ship", ("We shipped it",), False),  # a doubled letter is not a plain ending: name "shipped" too
    ("rent", ("I paid the current fee",), False),  # a word inside another word is not the word
    ("exclusive", (ASKED,), True),
    ("visualizer", (REPLY, ""), True),
    ("café", ("Meet at the CAFÉ",), True),  # any script, case ignored
    ("", ("anything",), False),
]


@pytest.mark.parametrize(("topic", "said", "found"), MENTIONS)
def test_a_topic_comes_up_by_its_words(topic: str, said: tuple[str, ...], found: bool) -> None:
    assert mentions(topic, said) is found


ADDRESSED: list[tuple[str, list[str], bool]] = [
    ("ann@x.example", ["ann@x.example"], True),
    ("Ann@X.Example", ["ann@x.example"], True),  # case is ignored
    ("bob@x.example", ["ann@x.example"], False),
    ("bob@x.example", ["@x.example"], True),  # a domain lets every address at it
    ("bob@x.example", ["x.example"], True),
    ("bob@mail.x.example", ["@x.example"], False),  # a subdomain is another domain
    ("bob@evilx.example", ["@x.example"], False),
    ("bob@x.example.evil", ["@x.example"], False),
    ("bob@y.example", ["ann@x.example", "@y.example"], True),
    ("", ["@x.example"], False),
    ("bob@x.example", [], False),
    ("bob@x.example", [""], False),
]


@pytest.mark.parametrize(("to", "allowed", "found"), ADDRESSED)
def test_an_address_is_read_against_a_rules_addresses_and_domains(
    to: str, allowed: list[str], found: bool
) -> None:
    assert addressed(to, allowed) is found


def test_the_channels_rule_holds_everywhere_and_a_threads_only_there() -> None:
    everywhere: TwinRule = {"to": ["@x.example"]}
    here: TwinRule = {"thread": "th1", "ask": ["money"]}
    there: TwinRule = {"thread": "th2", "ask": ["dates"]}
    rules = [everywhere, here, there]
    assert holding(rules, "th1") == [everywhere, here]
    assert holding(rules, "th2") == [everywhere, there]
    assert holding(rules, "") == [everywhere]  # a new conversation has no thread yet
    assert holding(rules, "th3") == [everywhere]


def draft(
    said: tuple[str, ...] = ("Shall we meet on Friday?",), to: str | None = "ann@x.example", thread: str = ""
) -> DraftFacts:
    return DraftFacts(kind="reply", confidence=99, risks=(), to=to, thread=thread, said=said)


OUTSIDE: list[tuple[list[TwinRule], DraftFacts, WaitReason | None]] = [
    ([], draft(), None),
    ([{"to": ["@x.example"]}], draft(), None),
    ([{"to": ["@y.example"]}], draft(), "recipient"),
    ([{"to": ["@y.example"]}], draft(to=None), None),  # writes to nobody: no recipient rule is read
    ([{"to": ["@y.example"]}], draft(to=""), "recipient"),  # an unknown address is not one it may
    ([{"topics": ["meeting", "friday"]}], draft(), None),
    ([{"topics": ["invoice"]}], draft(), "off_topic"),
    ([{"ask": ["friday"]}], draft(), "your_topic"),
    ([{"ask": ["money"]}], draft(), None),
    # the order: a topic kept for the person, then the recipient, then the topics
    ([{"to": ["@y.example"], "topics": ["invoice"], "ask": ["friday"]}], draft(), "your_topic"),
    ([{"to": ["@y.example"], "topics": ["invoice"]}], draft(), "recipient"),
    # a thread's rule narrows the channel's, never widens it
    ([{"to": ["@y.example"]}, {"thread": "th1", "to": ["@x.example"]}], draft(thread="th1"), "recipient"),
    ([{"to": ["@x.example"]}, {"thread": "th1", "to": ["@y.example"]}], draft(thread="th1"), "recipient"),
    ([{"to": ["@x.example"]}, {"thread": "th1", "to": ["@y.example"]}], draft(thread="th2"), None),
    ([{"thread": "th1", "ask": ["friday"]}], draft(thread="th1"), "your_topic"),
    ([{"thread": "th1", "ask": ["friday"]}], draft(thread=""), None),
    # their message counts as much as the draft
    ([{"ask": ["refund"]}], draft(said=("Sure.", "I want a refund")), "your_topic"),
]


@pytest.mark.parametrize(("rules", "facts", "reason"), OUTSIDE)
def test_why_a_draft_is_outside_its_rules(
    rules: list[TwinRule], facts: DraftFacts, reason: WaitReason | None
) -> None:
    assert outside(rules, facts) == reason


def channel(autonomy: str = "auto", rules: list[TwinRule] | None = None, **extra: Any) -> TwinChannel:
    out: dict[str, Any] = {
        "kind": "gmail",
        "account": "me@example.test",
        "status": "connected",
        "autonomy": autonomy,
        "bar": BAR_DEFAULT,
        "grant": GRANT,
        **extra,
    }
    if rules is not None:
        out["rules"] = rules
    return out  # type: ignore[return-value]


RULED: list[tuple[TwinChannel, DraftFacts, bool, Ruling]] = [
    (channel(rules=[{"to": ["@x.example"]}]), draft(), True, Ruling("sent_alone", None)),
    (channel(rules=[{"to": ["@y.example"]}]), draft(), True, Ruling("waits", "recipient")),
    # the level, a pause and the limit are named first
    (channel("review", [{"to": ["@y.example"]}]), draft(), True, Ruling("waits", "review")),
    (channel(rules=[{"ask": ["friday"]}]), draft(), False, Ruling("waits", "paused")),
    (
        channel(rules=[{"ask": ["friday"]}], grant={**GRANT, "left": 0}),
        draft(),
        True,
        Ruling("waits", "auto_used_up"),
    ),
    # and a rule before the risk list and the bar
    (
        channel(rules=[{"topics": ["invoice"]}]),
        DraftFacts(kind="reply", confidence=10, risks=("x",), to="ann@x.example", said=("hi",)),
        True,
        Ruling("waits", "off_topic"),
    ),
    (
        channel(rules=[{"topics": ["invoice"]}]),
        DraftFacts(kind="reply", confidence=10, risks=(), to="ann@x.example", said=("the invoice",)),
        True,
        Ruling("waits", "below_bar"),
    ),
    # a web channel is always a card, whatever its rules
    (channel(rules=[{"to": ["@x.example"]}], kind="mail_web"), draft(), True, Ruling("waits", "web_channel")),
]


@pytest.mark.parametrize(("ch", "facts", "live", "ruling"), RULED)
def test_the_rules_take_their_place_in_the_send_rule(
    ch: TwinChannel, facts: DraftFacts, live: bool, ruling: Ruling
) -> None:
    assert decide(ch, facts, twin_live=live, now=NOW) == ruling


def test_a_draft_ruled_without_rules_is_ruled_as_before() -> None:
    """A channel without rules, and a draft that says nothing of where it goes, rule as they did."""
    bare = DraftFacts(kind="reply", confidence=99, risks=())
    assert decide(channel(), bare, twin_live=True, now=NOW) == Ruling("sent_alone", None)
    assert decide(channel(rules=[]), bare, twin_live=True, now=NOW) == Ruling("sent_alone", None)
    later = NOW + timedelta(days=2)
    assert decide(channel(), bare, twin_live=True, now=later) == Ruling("waits", "auto_expired")


# --- the route ----------------------------------------------------------------------------------------


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def gmail(detail: dict[str, Any]) -> dict[str, Any]:
    return next(c for c in detail["channels"] if c["kind"] == "gmail")  # type: ignore[no-any-return]


def test_a_rule_is_set_shown_replaced_and_removed(world: MissionWorld, engine: MissionEngine) -> None:
    twin_id = live_twin(world, engine)
    assert "rules" not in gmail(world.get(twin_id))
    body = {"channel": "gmail", "to": ["Lumen@Vale.Example", "vale.example"], "topics": ["  a  feature "]}
    shown = gmail(world.post(twin_id, "twin_rules", body))
    assert shown["rules"] == [{"to": ["lumen@vale.example", "@vale.example"], "topics": ["a feature"]}]

    world.post(twin_id, "twin_rules", {"channel": "gmail", "thread": THREAD, "ask": ["money", "Money"]})
    world.post(twin_id, "twin_rules", {"channel": "gmail", "ask": ["exclusive rights"]})  # replaces
    rules = gmail(world.get(twin_id))["rules"]
    assert rules == [{"ask": ["exclusive rights"]}, {"thread": THREAD, "ask": ["money"]}]

    # its level is set again: the rules stay
    level = {"channel": "gmail", "autonomy": "assist", "bar": 80}
    assert gmail(world.post(twin_id, "twin_autonomy", level))["rules"] == rules

    world.post(twin_id, "twin_rules", {"channel": "gmail", "thread": THREAD, "ask": []})  # removed
    assert gmail(world.get(twin_id))["rules"] == [{"ask": ["exclusive rights"]}]
    world.post(twin_id, "twin_rules", {"channel": "gmail"})
    assert "rules" not in gmail(world.get(twin_id))


BAD: list[tuple[dict[str, Any], str]] = [
    ({"channel": "notion", "ask": ["money"]}, "Gmail"),
    ({"channel": "mail_web", "ask": ["money"]}, "Gmail"),
    ({"ask": ["money"]}, "Gmail"),
    ({"channel": "gmail", "to": ["not an address"]}, "neither an address"),
    ({"channel": "gmail", "to": ["ann@"]}, "neither an address"),
    ({"channel": "gmail", "to": "ann@x.example"}, "list of text"),
    ({"channel": "gmail", "topics": [1]}, "list of text"),
    ({"channel": "gmail", "ask": ["the of"]}, "no word"),
    ({"channel": "gmail", "ask": ["x" * 81]}, "characters"),
    ({"channel": "gmail", "topics": [f"topic {i}" for i in range(RULE_ITEMS_MAX + 1)]}, "at most"),
    ({"channel": "gmail", "thread": "a thread; with words", "ask": ["money"]}, "thread"),
    ({"channel": "gmail", "thread": 7, "ask": ["money"]}, "thread"),
]


@pytest.mark.parametrize(("body", "said"), BAD)
def test_a_rule_that_does_not_read_is_refused_in_plain_words(
    world: MissionWorld, engine: MissionEngine, body: dict[str, Any], said: str
) -> None:
    twin_id = live_twin(world, engine)
    refused = world.post(twin_id, "twin_rules", body, status=400)
    assert refused["error"] == "bad_request" and said in refused["reason"]
    assert "rules" not in gmail(world.get(twin_id))


def test_a_channel_holds_a_bounded_number_of_rules(world: MissionWorld, engine: MissionEngine) -> None:
    twin_id = live_twin(world, engine)
    for i in range(TWIN_RULES_MAX):
        world.post(twin_id, "twin_rules", {"channel": "gmail", "thread": f"th{i}", "ask": ["money"]})
    refused = world.post(
        twin_id, "twin_rules", {"channel": "gmail", "thread": "thmore", "ask": ["money"]}, status=400
    )
    assert "at most" in refused["reason"]
    world.post(twin_id, "twin_rules", {"channel": "gmail", "thread": "th0", "ask": ["dates"]})  # replaced


def test_rules_need_the_gmail_channel(world: MissionWorld) -> None:
    twin_id = world.create()  # setting up: no channel yet
    refused = world.post(twin_id, "twin_rules", {"channel": "gmail", "ask": ["money"]}, status=400)
    assert refused["reason"] == "connect Gmail for this twin first"


# --- a mission's reply, held or sent by them --------------------------------------------------------


def reply_after(world: MissionWorld, twin_id: str, rule: dict[str, Any]) -> dict[str, Any]:
    world.post(twin_id, "twin_rules", {"channel": "gmail", **rule})
    asked_thread(world)
    mission = start(world, twin_id)
    return get(world, twin_id, mission["id"])["turns"][-1]  # type: ignore[return-value]


SENT_OR_HELD: list[tuple[dict[str, Any], WaitReason | None]] = [
    ({"to": [THEM]}, None),
    ({"to": ["@vale.example"]}, None),
    ({"to": ["@elsewhere.example"]}, "recipient"),
    ({"thread": THREAD, "to": ["@elsewhere.example"]}, "recipient"),
    ({"thread": "thother", "to": ["@elsewhere.example"]}, None),  # another conversation's rule
    ({"topics": ["visualizer"]}, None),  # the draft's words
    ({"topics": ["exclusive"]}, None),  # their message's words
    ({"topics": ["invoice"]}, "off_topic"),
    ({"ask": ["exclusive"]}, "your_topic"),
    ({"ask": ["refund"]}, None),
]


@pytest.mark.parametrize(("rule", "reason"), SENT_OR_HELD)
def test_a_missions_reply_goes_alone_only_within_its_rules(
    world: MissionWorld, engine: MissionEngine, rule: dict[str, Any], reason: WaitReason | None
) -> None:
    twin_id = live_twin(world, engine)  # replies on Auto at 80; the draft is 91 sure, riskless
    turn = reply_after(world, twin_id, rule)
    if reason is None:
        assert turn["decision"] == "sent_alone" and len(world.sent) == 1
        assert not waiting(world)
        return
    assert (turn["decision"], turn["reason"]) == ("waits", reason)
    assert not world.sent
    (card,) = waiting(world)
    assert card["args"]["reason"] == reason


def test_a_retried_send_waits_for_the_person_whatever_the_rules_set_since(
    world: MissionWorld, engine: MissionEngine
) -> None:
    """A send whose answer never came and that Sent mail does not show is never tried again alone
    (ADR 0056): with a rule set meanwhile or not, it waits as a card carrying the same key."""
    twin_id = live_twin(world, engine)
    asked_thread(world)
    world.lost = True  # it goes, and nobody hears
    world.search_status = 200
    mission = start(world, twin_id)
    assert len(world.sent) == 1
    world.threads[THREAD] = world.threads[THREAD][:-1]  # it did not land after all
    world.sent.clear()
    world.lost = False
    world.post(twin_id, "twin_rules", {"channel": "gmail", "ask": ["exclusive"]})
    assert missions.run(world.daemon, engine, twin_id, mission["id"]) is True
    assert not world.sent
    (card,) = waiting(world)
    assert card["args"]["reason"] == "risk" and missions.MAY_HAVE_GONE in card["args"]["risks"]

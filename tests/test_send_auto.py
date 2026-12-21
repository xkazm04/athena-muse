"""A twin's automatic send (ADR 0056): recorded before it goes, in one transaction with the allowance it
spends; the conversation read again right before it goes; the subject the model chose checked with the
body; and a process that dies at any point leaves exactly one message in Gmail and one send spent. And a
signed send: a twin paused while the signature waited for the conversation sends nothing."""

from __future__ import annotations

import contextlib
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.engine import TextDelta, ToolCall, Usage
from athena.twins import missions
from athena.twins.rehearse import DRAFT_RULES
from crash_kit import Crash, CrashWorld, approved_without_receipt, client_of, die, unsettled
from missions_kit import GOAL, THREAD, MissionEngine, MissionWorld, live_twin, use
from test_twin_missions import asked_thread, get, sign, start, waiting
from test_twin_send_checks import held

NEW_PERSON = "new.person@example.org"
OPENING = "Hi Lumen, I'd love to feature 'Glass Harbor' on my channel with a full visualizer. Up for it?"


class Drafting(MissionEngine):
    """A MissionEngine that can run something while it drafts (`while_drafting`, once)."""

    def __init__(self) -> None:
        super().__init__()
        self.while_drafting: Callable[[], None] | None = None

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        if self.live and DRAFT_RULES in str(messages[0]["content"]) and self.while_drafting is not None:
            hook, self.while_drafting = self.while_drafting, None
            hook()
        yield from super().complete(messages, tools)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> Drafting:
    found = Drafting()
    use(monkeypatch, found)
    return found


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


def gmail_grant(world: MissionWorld, twin_id: str) -> dict[str, Any]:
    channel = next(c for c in world.get(twin_id)["channels"] if c["kind"] == "gmail")
    return dict(channel["grant"])


def first_messages_alone(world: MissionWorld, twin_id: str, sends: int = 10) -> None:
    """Auto for first messages too (no split), at 80, for `sends` messages."""
    world.post(twin_id, "twin_autonomy", {"channel": "gmail", "autonomy": "auto", "bar": 80, "sends": sends})


# --- the conversation read again right before it goes ------------------------------------------------


def test_a_message_that_came_while_it_drafted_holds_the_send_and_spends_nothing(
    world: MissionWorld, engine: Drafting, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    left = gmail_grant(world, twin_id)["left"]
    engine.while_drafting = lambda: world.they_write(THREAD, "Can I talk to a real person please?")
    mission = start(world, twin_id)
    assert world.sent == []  # its reply answered a conversation that had moved on
    assert mission["note"] == missions.MOVED_NOTE
    assert gmail_grant(world, twin_id)["left"] == left
    assert [t["side"] for t in mission["turns"]] == ["twin", "other"]  # no turn for what never went
    # the next check reads the new message: a request for a person hands it back, nothing drafted
    assert missions.run(daemon, engine, twin_id, mission["id"]) is True
    after = get(world, twin_id, mission["id"])
    assert after["state"] == "handed_back" and world.sent == []
    assert engine.calls == ["judge", "draft"]


def test_a_twin_paused_while_the_signature_waited_its_turn_sends_nothing(
    world: MissionWorld, engine: Drafting, monkeypatch: pytest.MonkeyPatch
) -> None:
    twin_id, _, card = held(world, engine)
    real = missions._held

    @contextlib.contextmanager
    def held_after_a_pause(mission_id: str, *, wait: bool) -> Iterator[bool]:
        world.post(twin_id, "twin_pause")  # the person pauses it while a check holds the conversation
        with real(mission_id, wait=wait) as got:
            yield got

    monkeypatch.setattr(missions, "_held", held_after_a_pause)
    assert sign(world, card["id"], status=400)["reason"] == missions.PAUSED_SIGN
    assert world.sent == [] and [c["id"] for c in waiting(world)] == [card["id"]]


# --- the whole envelope -----------------------------------------------------------------------------


def test_a_subject_the_model_chose_is_checked_like_the_body_before_it_goes_alone(
    world: MissionWorld, engine: Drafting
) -> None:
    twin_id = live_twin(world, engine)
    first_messages_alone(world, twin_id)
    engine.draft = {"text": OPENING, "subject": "Your $500 feature offer", "confidence": 95, "risks": []}
    start(world, twin_id, NEW_PERSON)
    assert world.sent == []
    (card,) = waiting(world)
    assert card["args"]["reason"] == "risk"
    assert any("$500" in risk for risk in card["args"]["risks"])

    engine.draft = {"text": OPENING, "subject": "Glass Harbor on my channel", "confidence": 95, "risks": []}
    start(world, twin_id, "other.person@example.org")
    (sent,) = world.sent  # a clean envelope still goes alone
    assert sent["subject"] == "Glass Harbor on my channel"


# --- recorded before it goes ------------------------------------------------------------------------


def test_the_send_is_recorded_with_the_allowance_it_spends_before_it_goes(
    world: MissionWorld, engine: Drafting, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    seen: list[tuple[Any, Any, int]] = []
    real = missions._deliver

    def deliver(d: Daemon, mission: dict[str, Any], params: dict[str, Any]) -> Any:
        stored = d.twins.one("missions", twin_id, mission["id"])
        op = d.gate.operations.get(params["idempotency_key"])
        seen.append((stored and stored.get("_pending"), op, gmail_grant(world, twin_id)["left"]))
        return real(d, mission, params)

    monkeypatch.setattr(missions, "_deliver", deliver)
    left = gmail_grant(world, twin_id)["left"]
    mission = start(world, twin_id)
    ((pending, op, then),) = seen
    assert pending is not None and pending["key"] == op.key and then == left - 1
    assert (op.state, op.actor, op.card_id) == ("dispatching", "twin", None)
    assert op.grant_id == gmail_grant(world, twin_id)["granted"]
    after = daemon.twins.one("missions", twin_id, mission["id"])
    assert after is not None and "_pending" not in after
    done = daemon.gate.operations.get(op.key)
    assert done is not None and done.state == "confirmed"
    (receipt,) = [r for r in daemon.receipts.by_key(op.key)]
    assert (receipt["actor"], receipt["outcome"], receipt["action"]) == ("twin", "ok", "gmail.send_mail")


def test_a_refused_send_gives_its_send_back_to_the_limit_it_was_spent_from(
    world: MissionWorld, engine: Drafting
) -> None:
    twin_id = live_twin(world, engine)
    asked_thread(world)
    left = gmail_grant(world, twin_id)["left"]
    world.send_status = 400
    mission = start(world, twin_id)
    assert mission["state"] == "handed_back" and world.sent == []
    assert gmail_grant(world, twin_id)["left"] == left


# --- the process dies --------------------------------------------------------------------------------


POINTS = ("after the intent", "after the provider accepted", "before the end")


@pytest.mark.parametrize("thread", [THREAD, NEW_PERSON])
@pytest.mark.parametrize("point", POINTS)
def test_an_automatic_send_cut_off_at_any_point_goes_exactly_once_and_spends_one(
    tmp_path: Path, engine: Drafting, monkeypatch: pytest.MonkeyPatch, point: str, thread: str
) -> None:
    home = tmp_path / "data"
    daemon = Daemon.open(home)
    world = CrashWorld(daemon, client_of(daemon))
    try:
        twin_id = live_twin(world, engine)
        first_messages_alone(world, twin_id)
        sends = gmail_grant(world, twin_id)["sends"]
        if thread == THREAD:
            asked_thread(world)
        else:
            engine.draft = {"text": OPENING, "subject": "Glass Harbor", "confidence": 95, "risks": []}
        real = missions._deliver

        def deliver(d: Daemon, mission: dict[str, Any], params: dict[str, Any]) -> Any:
            if point == "after the intent":
                die(d, point)
            got = real(d, mission, params)
            if point == "before the end":
                die(d, point)
            return got

        if point == "after the provider accepted":
            world.die_after_send = True
        else:
            monkeypatch.setattr(missions, "_deliver", deliver)
        mission_id = missions.create(daemon, twin_id, {"thread": thread, "goal": GOAL})
        with pytest.raises(Crash):  # straight in: a route would turn the process's death into a 500
            missions.run(daemon, engine, twin_id, mission_id)
        monkeypatch.setattr(missions, "_deliver", real)

        fresh = world.reopen(home)
        assert unsettled(fresh) == []
        missions.run(fresh, engine, twin_id, mission_id)
        for card in waiting(world):  # what may have gone is the person's to send again
            sign(world, card["id"])
        missions.run(fresh, engine, twin_id, mission_id)
        assert len(world.sent) == 1
        assert gmail_grant(world, twin_id)["left"] == sends - 1
        assert unsettled(fresh) == [] and approved_without_receipt(fresh) == []
    finally:
        for d in (daemon, world.daemon):
            with contextlib.suppress(BaseException):
                d.store.close()

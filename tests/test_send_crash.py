"""A closed app never leaves an action half done (ADR 0056): the process dies at a named point (after the
signature, after Gmail took the message, before the receipt), a new daemon opens on the same data, and
every signed run ends with its receipt. One that is known to have happened ends approved; one that may
have happened goes back to the person, marked interrupted, and never runs again on its own; one that
never ran goes back as it was. A signed send goes exactly once."""

from __future__ import annotations

import contextlib
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import Card
from athena.gate import Gate
from athena.memory import memory_sha
from athena.operations import INTERRUPTED, NOT_RUN
from athena.turn import execute
from athena.twins import missions
from crash_kit import (
    Crash,
    CrashWorld,
    approved_without_receipt,
    client_of,
    die,
    reopen,
    unsettled,
)
from missions_kit import MissionEngine, MissionWorld, use
from records_kit import creator, project
from test_twin_missions import sign
from test_twin_send_checks import held


@pytest.fixture
def home(tmp_path: Path) -> Path:
    return tmp_path / "data"


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


@pytest.fixture
def opened(home: Path) -> Iterator[list[Daemon]]:
    """Every daemon a test opens on `home`, closed at the end."""
    out: list[Daemon] = []
    yield out
    for d in out:
        with contextlib.suppress(BaseException):  # a dead one's connection is gone already
            d.store.close()


def receipts_of(daemon: Daemon, card_id: str) -> list[dict[str, Any]]:
    rows = daemon.store.query("SELECT * FROM receipts WHERE card_id = ? ORDER BY rowid", (card_id,))
    return [dict(r) for r in rows]


def forget_args(row: Any) -> dict[str, Any]:
    """A forget card's arguments as a turn files them (ADR NEXT-O)."""
    text = row["line"]
    return {"id": row["id"], "text": text, "sha": memory_sha(text)}


def dies_before_the_receipt(monkeypatch: pytest.MonkeyPatch, daemon: Daemon) -> None:
    """The run returned; the process dies before its end (receipt, operation, card) commits."""
    real = Gate._close
    fired: list[bool] = []

    def closing(self: Gate, *args: Any, **kwargs: Any) -> Card:
        if not fired:
            fired.append(True)
            die(daemon, "before the receipt")
        return real(self, *args, **kwargs)

    monkeypatch.setattr(Gate, "_close", closing)


# --- any signed card ----------------------------------------------------------------------------------


def test_a_run_cut_off_after_the_signature_goes_back_marked_interrupted_and_never_runs_on_its_own(
    home: Path, opened: list[Daemon]
) -> None:
    daemon = Daemon.open(home)
    opened.append(daemon)
    space = daemon.spaces.create({"name": "Mix"})["id"]
    card = daemon.gate.file(space, "propose_brief", {"brief": "Ship the EP"}, "Change the brief")
    daemon.gate.set_executor(lambda _c: die(daemon, "after approve"))
    with pytest.raises(Crash):
        daemon.gate.resolve(card["id"], "approve")

    fresh = reopen(daemon, home)
    opened.append(fresh)
    after = fresh.gate.get(card["id"])
    assert after["state"] == "waiting" and after["args"]["interrupted"]["why"] == INTERRUPTED
    (receipt,) = receipts_of(fresh, card["id"])
    assert (receipt["outcome"], receipt["reason"], receipt["actor"]) == ("unknown", INTERRUPTED, "person")
    assert unsettled(fresh) == [] and approved_without_receipt(fresh) == []
    # nothing ran again on its own; the person's next signature is a new decision
    ran: list[str] = []
    fresh.gate.set_executor(lambda c: ran.append(c["id"]) or "The project's brief is changed.")
    assert ran == []
    assert fresh.gate.resolve(card["id"], "approve")["state"] == "approved" and ran == [card["id"]]
    assert [r["outcome"] for r in receipts_of(fresh, card["id"])] == ["unknown", "ok"]


def test_a_forget_cut_off_before_its_receipt_is_found_done_at_the_next_start(
    home: Path, opened: list[Daemon], monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon = Daemon.open(home)
    opened.append(daemon)
    row = daemon.memory.write_fact("", "Alex takes oat milk")
    card = daemon.gate.file("", "forget", forget_args(row), "Forget: Alex takes oat milk")
    daemon.gate.set_executor(lambda c: execute(daemon, c))
    dies_before_the_receipt(monkeypatch, daemon)
    with pytest.raises(Crash):
        daemon.gate.resolve(card["id"], "approve")

    fresh = reopen(daemon, home)
    opened.append(fresh)
    after = fresh.gate.get(card["id"])
    assert (after["state"], after.get("outcome")) == ("approved", "Forgotten.")
    (receipt,) = receipts_of(fresh, card["id"])
    assert receipt["outcome"] == "ok"
    assert unsettled(fresh) == [] and approved_without_receipt(fresh) == []


def test_a_forget_cut_off_before_it_ran_goes_back_as_it_was(home: Path, opened: list[Daemon]) -> None:
    daemon = Daemon.open(home)
    opened.append(daemon)
    row = daemon.memory.write_fact("", "Alex takes oat milk")
    card = daemon.gate.file("", "forget", forget_args(row), "Forget: Alex takes oat milk")
    daemon.gate.set_executor(lambda _c: die(daemon, "after approve"))
    with pytest.raises(Crash):
        daemon.gate.resolve(card["id"], "approve")

    fresh = reopen(daemon, home)
    opened.append(fresh)
    after = fresh.gate.get(card["id"])
    assert after["state"] == "waiting" and "interrupted" not in after["args"]
    (receipt,) = receipts_of(fresh, card["id"])
    assert (receipt["outcome"], receipt["reason"]) == ("failed", NOT_RUN)
    assert fresh.memory.get(row["id"])["line"] == "Alex takes oat milk"


def test_a_record_cut_off_before_its_receipt_is_found_kept_at_the_next_start(
    home: Path, opened: list[Daemon], monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon = Daemon.open(home)
    opened.append(daemon)
    space = project(daemon)
    card = daemon.gate.file(space, "record_put", {"kind": "creator", "body": creator()}, "Keep: creator")
    daemon.gate.set_executor(lambda c: execute(daemon, c))
    dies_before_the_receipt(monkeypatch, daemon)
    with pytest.raises(Crash):
        daemon.gate.resolve(card["id"], "approve")

    fresh = reopen(daemon, home)
    opened.append(fresh)
    after = fresh.gate.get(card["id"])
    assert after["state"] == "approved" and after.get("outcome", "").startswith("Kept as revision 1 of")
    assert [r["outcome"] for r in receipts_of(fresh, card["id"])] == ["ok"]
    assert len(fresh.records.latest(space, "creator")) == 1
    assert unsettled(fresh) == [] and approved_without_receipt(fresh) == []


def test_a_run_cut_off_while_the_app_lives_goes_back_marked_interrupted(daemon: Daemon) -> None:
    class Stopped(BaseException):
        pass

    def executor(_card: Card) -> str:
        raise Stopped

    daemon.gate.set_executor(executor)
    space = daemon.spaces.create({"name": "Mix"})["id"]
    card = daemon.gate.file(space, "propose_brief", {"brief": "Ship the EP"}, "Change the brief")
    with pytest.raises(Stopped):
        daemon.gate.resolve(card["id"], "approve")
    after = daemon.gate.get(card["id"])
    assert after["state"] == "waiting" and after["args"]["interrupted"]["why"] == INTERRUPTED
    assert [r["outcome"] for r in receipts_of(daemon, card["id"])] == ["unknown"]
    assert unsettled(daemon) == []


# --- a signed twin send -------------------------------------------------------------------------------


POINTS = ("after approve", "after the provider accepted", "before the receipt")


@pytest.mark.parametrize("point", POINTS)
def test_a_signed_send_cut_off_at_any_point_goes_exactly_once(
    home: Path,
    opened: list[Daemon],
    engine: MissionEngine,
    monkeypatch: pytest.MonkeyPatch,
    point: str,
) -> None:
    daemon = Daemon.open(home)
    opened.append(daemon)
    world = CrashWorld(daemon, client_of(daemon))
    _, _, card = held(world, engine)
    real_sign: Callable[[Daemon, Card], str] = missions.sign
    if point == "after approve":
        monkeypatch.setattr(missions, "sign", lambda d, _c: die(d, point))
    elif point == "after the provider accepted":
        world.die_after_send = True
    else:
        dies_before_the_receipt(monkeypatch, daemon)
    with pytest.raises(Crash):
        daemon.gate.resolve(card["id"], "approve")
    monkeypatch.setattr(missions, "sign", real_sign)

    fresh = world.reopen(home)
    opened.append(fresh)
    assert unsettled(fresh) == [] and approved_without_receipt(fresh) == []
    if fresh.gate.get(card["id"])["state"] == "waiting":  # back to the person: signing again goes once
        sign(world, card["id"])
    assert len(world.sent) == 1
    assert fresh.gate.get(card["id"])["state"] == "approved"
    assert unsettled(fresh) == [] and approved_without_receipt(fresh) == []


def test_a_signed_run_that_broke_after_gmail_took_it_is_found_not_sent_again(
    daemon: Daemon, client: Any, engine: MissionEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    world = MissionWorld(daemon, client)
    _, _, card = held(world, engine)
    judged = missions.examples.judged

    def broken(*_args: Any, **_kwargs: Any) -> None:
        raise RuntimeError("the disk is full")

    monkeypatch.setattr(missions.examples, "judged", broken)
    refused = sign(world, card["id"], status=400)
    assert refused["reason"] == missions.BROKE_SIGN and len(world.sent) == 1
    back = daemon.gate.get(card["id"])
    assert back["state"] == "waiting" and back["args"]["pending"]["key"] == back["args"]["idempotency_key"]
    assert [r["outcome"] for r in receipts_of(daemon, card["id"])] == ["unknown"]

    monkeypatch.setattr(missions.examples, "judged", judged)
    found = sign(world, card["id"])
    assert (found["state"], found["outcome"]) == ("approved", missions.FOUND_SIGN)
    assert len(world.sent) == 1 and unsettled(daemon) == []

"""ADR 0064 with ADR 0056: a signed `remember` card the app closed in the middle of is settled at the next
start by whether its fact is there, and never kept twice."""

from __future__ import annotations

import contextlib
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.contracts import Card
from athena.engine import ToolCall
from athena.operations import NOT_RUN
from crash_kit import Crash, approved_without_receipt, die, reopen, unsettled
from test_send_crash import dies_before_the_receipt
from test_taint import FACT, facts, live, remember


@pytest.fixture
def home(tmp_path: Path) -> Path:
    return tmp_path / "data"


@pytest.fixture
def opened(home: Path) -> Iterator[list[Daemon]]:
    """Every daemon a test opens on `home`, closed at the end."""
    out: list[Daemon] = []
    yield out
    for d in out:
        with contextlib.suppress(BaseException):  # a dead one's connection is gone already
            d.store.close()


def asked_to_keep(daemon: Daemon, space: str = "") -> Card:
    """A fact a tainted turn asked for: its card waits."""
    with live() as source:
        turn.dispatch(daemon, space, ToolCall("c1", "no_such_tool", {}), source=source)
        done = remember(daemon, space, source)
    assert done.card is not None
    return done.card


def receipts_of(daemon: Daemon, card_id: str) -> list[dict[str, Any]]:
    rows = daemon.store.query("SELECT * FROM receipts WHERE card_id = ? ORDER BY rowid", (card_id,))
    return [dict(r) for r in rows]


def test_a_kept_fact_cut_off_before_its_receipt_is_found_kept_at_the_next_start(
    home: Path, opened: list[Daemon], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Before the checker: the card went back to the person marked interrupted, and signing it again
    kept the fact twice."""
    daemon = Daemon.open(home)
    opened.append(daemon)
    card = asked_to_keep(daemon)
    daemon.gate.set_executor(lambda c: turn.execute(daemon, c))
    dies_before_the_receipt(monkeypatch, daemon)
    with pytest.raises(Crash):
        daemon.gate.resolve(card["id"], "approve")

    fresh = reopen(daemon, home)
    opened.append(fresh)
    after = fresh.gate.get(card["id"])
    assert (after["state"], after.get("outcome")) == ("approved", "Kept.")
    assert [r["outcome"] for r in receipts_of(fresh, card["id"])] == ["ok"]
    assert unsettled(fresh) == [] and approved_without_receipt(fresh) == []
    fresh.gate.set_executor(lambda c: turn.execute(fresh, c))
    assert fresh.gate.resolve(card["id"], "approve")["state"] == "approved"  # the same signature again
    assert [f["line"] for f in facts(fresh, "")] == [FACT]


def test_a_kept_fact_cut_off_before_it_ran_goes_back_as_it_was(home: Path, opened: list[Daemon]) -> None:
    daemon = Daemon.open(home)
    opened.append(daemon)
    card = asked_to_keep(daemon)
    daemon.gate.set_executor(lambda _c: die(daemon, "after approve"))
    with pytest.raises(Crash):
        daemon.gate.resolve(card["id"], "approve")

    fresh = reopen(daemon, home)
    opened.append(fresh)
    after = fresh.gate.get(card["id"])
    assert after["state"] == "waiting" and "interrupted" not in after["args"]
    (receipt,) = receipts_of(fresh, card["id"])
    assert (receipt["outcome"], receipt["reason"]) == ("failed", NOT_RUN)
    assert facts(fresh, "") == []
    fresh.gate.set_executor(lambda c: turn.execute(fresh, c))
    assert fresh.gate.resolve(card["id"], "approve")["state"] == "approved"
    assert [f["line"] for f in facts(fresh, "")] == [FACT]

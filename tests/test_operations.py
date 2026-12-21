"""Operations (ADR 0056): a signed card's run is recorded before it is dispatched, in the same transaction
as the signature, and its result, its receipt and the card's end commit together."""

from __future__ import annotations

import sqlite3
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import Card
from athena.errors import ApiError


def operation(daemon: Daemon, key: str) -> dict[str, Any] | None:
    rows = daemon.store.query("SELECT * FROM operations WHERE key = ?", (key,))
    return dict(rows[0]) if rows else None


def receipts_of(daemon: Daemon, card_id: str) -> list[dict[str, Any]]:
    return [dict(r) for r in daemon.store.query("SELECT * FROM receipts WHERE card_id = ?", (card_id,))]


def brief_card(daemon: Daemon) -> Card:
    space = daemon.spaces.create({"name": "Mix"})["id"]
    return daemon.gate.file(space, "propose_brief", {"brief": "Ship the EP"}, "Change the brief")


def test_the_signature_and_the_run_it_authorizes_commit_together(daemon: Daemon) -> None:
    seen: list[tuple[str, dict[str, Any] | None]] = []

    def executor(card: Card) -> str:
        seen.append((daemon.gate.get(card["id"])["state"], operation(daemon, card["id"])))
        return "The project's brief is changed."

    daemon.gate.set_executor(executor)
    card = brief_card(daemon)
    daemon.gate.resolve(card["id"], "approve")
    ((state, during),) = seen
    assert state == "approved" and during is not None
    assert (during["state"], during["card_id"], during["action"], during["actor"]) == (
        "authorized",
        card["id"],
        "propose_brief",
        "person",
    )
    assert during["space_id"] == card["space_id"] and len(during["digest"]) == 64
    after = operation(daemon, card["id"])
    assert after is not None and after["state"] == "confirmed"
    (receipt,) = receipts_of(daemon, card["id"])
    assert receipt["outcome"] == "ok" and daemon.gate.get(card["id"])["outcome"] == receipt["reason"]


def test_a_receipt_that_cannot_be_kept_never_leaves_an_approved_card_without_one(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    real = daemon.store.run

    def failing(sql: str, params: tuple[Any, ...] = ()) -> int:
        if sql.startswith("INSERT INTO receipts"):
            raise sqlite3.OperationalError("disk I/O error")
        return real(sql, params)

    daemon.gate.set_executor(lambda _card: "Done.")
    card = brief_card(daemon)
    monkeypatch.setattr(daemon.store, "run", failing)
    with pytest.raises(sqlite3.OperationalError):
        daemon.gate.resolve(card["id"], "approve")
    # the run's end did not commit, so nothing claims it ended: the run stays open for the next start
    assert receipts_of(daemon, card["id"]) == []
    after = daemon.gate.get(card["id"])
    assert after["state"] == "approved" and "outcome" not in after
    op = operation(daemon, card["id"])
    assert op is not None and op["state"] == "authorized"


def test_a_failed_run_ends_its_operation_with_its_receipt_and_a_new_signature_tries_again(
    daemon: Daemon,
) -> None:
    answers = iter([ApiError("bad_request", "the app is gone"), "Done."])

    def executor(_card: Card) -> str:
        nxt = next(answers)
        if isinstance(nxt, Exception):
            raise nxt
        return nxt

    daemon.gate.set_executor(executor)
    card = brief_card(daemon)
    with pytest.raises(ApiError, match="the app is gone"):
        daemon.gate.resolve(card["id"], "approve")
    assert daemon.gate.get(card["id"])["state"] == "waiting"
    op = operation(daemon, card["id"])
    assert op is not None and op["state"] == "refused"
    assert [r["outcome"] for r in receipts_of(daemon, card["id"])] == ["failed"]

    assert daemon.gate.resolve(card["id"], "approve")["outcome"] == "Done."
    op = operation(daemon, card["id"])
    assert op is not None and op["state"] == "confirmed"
    assert [r["outcome"] for r in receipts_of(daemon, card["id"])] == ["failed", "ok"]


def test_a_decline_authorizes_nothing(daemon: Daemon) -> None:
    daemon.gate.set_executor(lambda _card: "Done.")
    card = brief_card(daemon)
    daemon.gate.resolve(card["id"], "decline")
    assert operation(daemon, card["id"]) is None and receipts_of(daemon, card["id"]) == []

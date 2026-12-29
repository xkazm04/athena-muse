"""Crash points for the send-safety tests (ADR 0056): the daemon's process dies at a named point, and a
new daemon is opened on the same data folder.

`die` stands for the process being killed. The daemon's connection is swapped for a dead one before
`Crash` (a BaseException, so no `except Exception` catches it) is raised: from then on every statement
raises `Crash` again, so nothing a `finally` or an `except BaseException` tries afterwards is written,
and a transaction left open is rolled back, as the end of the process would. `reopen` closes what was
left and opens a new daemon on the same folder; opening it settles what the dead one left
(`Gate.start`). Nothing here reaches a network.
"""

from __future__ import annotations

import contextlib
import sqlite3
from pathlib import Path
from typing import Any, NoReturn

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import Card
from athena.gate import Gate
from athena.server import create_app
from missions_kit import MissionWorld

TOKEN = "t"


class Crash(BaseException):
    """The process died at this point."""


class _Dead:
    """The connection of a process that died: every statement raises `Crash`; a rollback still rolls
    the real connection back, as the process's end would."""

    def __init__(self, real: sqlite3.Connection) -> None:
        self.real = real

    @property
    def in_transaction(self) -> bool:
        return self.real.in_transaction

    def execute(self, sql: str, *_: Any) -> Any:
        if sql.strip().upper() == "ROLLBACK":
            with contextlib.suppress(sqlite3.Error):
                self.real.execute("ROLLBACK")
            return None
        raise Crash("the process is gone")

    def executescript(self, *_: Any) -> Any:
        raise Crash("the process is gone")

    def close(self) -> None:
        self.real.close()


def die(daemon: Daemon, point: str) -> NoReturn:
    """The process dies here: nothing more is written."""
    daemon.store._db = _Dead(daemon.store._db)  # type: ignore[assignment]
    raise Crash(point)


def dead(daemon: Daemon) -> bool:
    return isinstance(daemon.store._db, _Dead)


def client_of(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})


def reopen(daemon: Daemon, data_dir: Path) -> Daemon:
    """A new daemon on the same folder, after the old one died; its connected accounts are carried over
    (the fakes keep them in memory, a real vault keeps them on disk)."""
    with contextlib.suppress(sqlite3.Error):
        daemon.store._db.close()
    fresh = Daemon.open(data_dir)
    fresh.connectors = daemon.connectors
    fresh.connectors.keep_receipts(fresh.receipts)
    return fresh


class CrashWorld(MissionWorld):
    """A MissionWorld whose Gmail can kill the daemon right after it took a send (`die_after_send`)."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.die_after_send = False

    def answer(self, method: str, address: str, headers: Any, body: bytes | None) -> Any:
        got = super().answer(method, address, headers, body)
        if method == "POST" and address.endswith("/messages/send") and self.die_after_send:
            self.die_after_send = False
            die(self.daemon, "after the provider accepted")
        return got

    def reopen(self, data_dir: Path) -> Daemon:
        self.daemon = reopen(self.daemon, data_dir)
        self.client = client_of(self.daemon)
        return self.daemon


def unsettled(daemon: Daemon) -> list[dict[str, Any]]:
    """Every operation still open: none may be left after a start."""
    rows = daemon.store.query("SELECT * FROM operations WHERE state IN ('authorized', 'dispatching')")
    return [dict(r) for r in rows]


def approved_without_receipt(daemon: Daemon) -> list[str]:
    """The approved cards without a receipt: never any."""
    return [
        r["id"]
        for r in daemon.store.query(
            "SELECT id FROM cards WHERE state = 'approved' "
            "AND id NOT IN (SELECT card_id FROM receipts WHERE card_id IS NOT NULL)"
        )
    ]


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

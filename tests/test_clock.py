"""The day she lives in: one shift, moved by the proving ground alone (docs/features/proving.md)."""

from __future__ import annotations

import ast
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from athena import clock
from athena.app import Daemon
from athena.browser import sites
from athena.connectors import vault
from athena.report import compose
from athena.routines import pages
from athena.twins import view

SOURCE = Path(clock.__file__).parent
LONG_AGO = timedelta(days=-90)


def _off(when: datetime) -> float:
    """How many days `when` is from the computer's own clock."""
    return (when - datetime.now(UTC)).total_seconds() / 86_400


def test_a_shifted_day_is_the_day_everything_is_stamped_with(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(clock, "_shift", LONG_AGO)
    fact = daemon.memory.write_fact("", "The rent is 900 euros.")
    row = daemon.ledger.record(
        surface="chat", space_id="", engine="scripted", model="m", latency_ms=1, ok=True
    )
    stamps = [clock.parse_iso(fact["created"]), clock.parse_iso(row["ts"]), clock.parse_iso(clock.now_iso())]
    read = [clock.now(), daemon.memory._now(), pages.now(), view._now()]
    for when in (*[s for s in stamps if s is not None], *read):
        assert _off(when) == pytest.approx(-90, abs=0.01)
    assert len([s for s in stamps if s is not None]) == 3
    # an age is counted on the shifted day too: what was read a minute ago is a minute old
    ago = clock.iso(clock.now() - timedelta(minutes=1))
    assert compose._age_s(ago) == pytest.approx(60, abs=3)
    assert sites._age_s(ago) == pytest.approx(60, abs=3)


def test_what_the_world_outside_dates_stays_real(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(clock, "_shift", LONG_AGO)
    assert _off(clock.real_now()) == pytest.approx(0, abs=0.01)
    assert _off(vault._now()) == pytest.approx(0, abs=0.01)


def test_nothing_in_the_app_reaches_the_shift() -> None:
    """No route, setting or environment variable: the name stands in `clock.py` alone, where it is set once,
    to zero, and that file reads nothing from outside."""
    assert clock._shift == timedelta(0)
    named = [p for p in SOURCE.rglob("*.py") if "_shift" in p.read_text(encoding="utf-8")]
    assert named == [SOURCE / "clock.py"]
    tree = ast.parse((SOURCE / "clock.py").read_text(encoding="utf-8"))
    written = [n for n in ast.walk(tree) if isinstance(n, ast.Name) and n.id == "_shift"]
    assert [type(n.ctx).__name__ for n in written].count("Store") == 1
    imported = {a.name for n in ast.walk(tree) if isinstance(n, ast.Import) for a in n.names}
    assert imported == {"ctypes", "secrets", "sys", "time"}
    assert not any(isinstance(n, ast.Global) for n in ast.walk(tree))

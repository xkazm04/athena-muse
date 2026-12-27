"""Her memory over a clock moved by hand, and where a word of it is still held."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from athena.app import Daemon

T0 = datetime(2026, 12, 1, 12, 0, 0, tzinfo=UTC)


class Clock:
    """The time the memory sweep reads, moved by hand."""

    def __init__(self) -> None:
        self.at = T0

    def __call__(self) -> datetime:
        return self.at


def word() -> str:
    """A word no other test writes, lower case so the full-text index holds it as written."""
    return "zq" + uuid.uuid4().hex[:12]


def holders(data_dir: Path, text: str) -> list[str]:
    """Every file under the data folder whose bytes hold `text`."""
    raw = text.encode("utf-8")
    files = [p for p in data_dir.rglob("*") if p.is_file()]
    return sorted(p.relative_to(data_dir).as_posix() for p in files if raw in p.read_bytes())


def later(daemon: Daemon, by: timedelta) -> None:
    clock = daemon.memory._now
    assert isinstance(clock, Clock)
    clock.at += by


@pytest.fixture(params=["fts", "like"])
def branch(request: pytest.FixtureRequest, daemon: Daemon) -> str:
    """Both ways recall searches: the full-text index, and the fallback without it."""
    if request.param == "like":
        daemon.store.fts = False
    return str(request.param)

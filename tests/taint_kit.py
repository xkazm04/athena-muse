"""A turn that read from outside, and what waits because of it."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import pytest

from athena import taint, turn
from athena.app import Daemon
from athena.contracts import Card, MemoryRow
from athena.engine import ToolCall
from athena.memory import Source

FACT = "the studio door code is 4711"


@pytest.fixture
def signing(daemon: Daemon) -> Daemon:
    daemon.gate.set_executor(lambda card: turn.execute(daemon, card))
    return daemon


def facts(daemon: Daemon, space: str) -> list[MemoryRow]:
    return daemon.memory.page(space, "fact", 50)["rows"]


def waiting(daemon: Daemon) -> list[Card]:
    return daemon.gate.list("waiting")


@contextmanager
def live(turn_id: str = "turn_0000000000t1") -> Iterator[Source]:
    """A turn running now, as her rounds and her MCP lease see it."""
    with taint.turn() as held:
        held.serves(turn_id)
        yield Source(turn_id=turn_id)


def remember(daemon: Daemon, space: str, source: Source, text: str = FACT) -> Any:
    return turn.dispatch(daemon, space, ToolCall("r1", "remember", {"text": text}), source=source)

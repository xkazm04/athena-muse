"""`hand_over`: a task goes from the talk to a project. The person signs it, and it runs there as an
ordinary turn, on that project's engine and under its rules; core hears in Athena's words how it ended."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena.browser.actions import Dispatched
from athena.contracts import Card
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.memory import Source

NAMES: frozenset[str] = frozenset({"hand_over"})


def offered(daemon: Daemon) -> list[dict[str, Any]]:
    return []  # WP2


def act(daemon: Daemon, args: dict[str, Any], source: Source) -> Dispatched:
    return Dispatched("That action is not offered here.", refused=True)  # WP2


def sign(daemon: Daemon, card: Card) -> str:
    """The signed card: starts the turn in the project and answers at once. Raising returns the card to
    waiting (the project is closed, closed to her, busy, or has no engine)."""
    raise ApiError("bad_request", "not built yet")  # WP2


def signed(daemon: Daemon, card: Card) -> str | None:
    """What came of a card the app closed in the middle of; None when its turn never began (ADR 0056)."""
    return None  # WP2

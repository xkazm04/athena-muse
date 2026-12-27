"""What the talk outside any project is about: kept on both turns of an exchange, corrected by the person,
and the reason an exchange may be recalled inside a project."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena.contracts import Focus, Turn
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon


def current(daemon: Daemon) -> Focus | None:
    """The last exchange's, while `partner_focus_minutes` have not passed since; None when unsure."""
    return None  # WP1


def stamp(daemon: Daemon, asked_id: str, reply_id: str, focus: Focus | None) -> str | None:
    """Keeps `focus` on both turns. Answers the project the exchange is remembered for, or None."""
    return None  # WP1


def correct(daemon: Daemon, body: dict[str, Any]) -> Turn:
    """The person says what an exchange was about (FocusBody): both turns and its memory move."""
    raise ApiError("bad_request", "not built yet")  # WP1


def earlier_today(daemon: Daemon) -> str:
    """The parts of today's talk her history no longer holds, by what they were about; "" for none."""
    return ""  # WP1

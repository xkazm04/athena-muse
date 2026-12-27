"""The day's opening: once a day, when the person comes to Home, where the projects stand and what she would
take up first. Computed by code: it costs nothing and says only what is on record."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import OpeningAnswer

if TYPE_CHECKING:
    from athena.app import Daemon


def said_today(daemon: Daemon) -> bool:
    return False  # WP3


def open_day(daemon: Daemon) -> OpeningAnswer:
    return {}  # WP3

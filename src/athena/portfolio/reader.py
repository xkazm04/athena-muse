"""Athena reads a project: its kind, where it stands and its road (ADR NEXT-sp). Package W1 fills this in."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon


def read_one(daemon: Daemon, space_id: str) -> None:
    """Reads one project now and keeps what she made of it (`store.put_reading`)."""
    raise ApiError("bad_request", "not built yet")

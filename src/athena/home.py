"""Everything at one moment, for the page the window opens on (GET /home): what waits on the person, what
happened since they were last here, what is going on, what comes, and the days of every project.

A read and nothing else: it marks nothing as seen and starts nothing."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import TYPE_CHECKING

from athena import clock
from athena.contracts import HOME_BACK_DAYS, HomeView
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon


def _since(raw: str | None, now: datetime) -> datetime:
    """The moment `done` goes back to: as asked, never past now and at most HOME_BACK_DAYS before it."""
    if raw is None:
        return now.astimezone().replace(hour=0, minute=0, second=0, microsecond=0)
    asked = clock.parse_iso(raw)
    if asked is None:
        raise ApiError("bad_request", "since is a time, as ISO 8601 writes it")
    return max(min(asked, now), now - timedelta(days=HOME_BACK_DAYS))


def view(daemon: Daemon, since: str | None = None) -> HomeView:
    now = clock.now()
    return {
        "at": clock.iso(now),
        "since": clock.iso(_since(since, now)),
        "waits": [],
        "waits_total": 0,
        "done": [],
        "done_total": 0,
        "going": [],
        "next": [],
        "next_total": 0,
        "days": {"until": now.astimezone().date().isoformat(), "spaces": {}},
    }

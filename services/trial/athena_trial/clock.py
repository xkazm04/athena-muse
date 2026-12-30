"""Times: whole seconds since 1970 in the store, ISO 8601 with a Z on the wire, days and months in UTC."""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta

_WIRE = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ")


def iso(at: float) -> str:
    return datetime.fromtimestamp(int(at), UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def seconds(text: str) -> int | None:
    """The time a caller wrote, or None when it is not written as the contract says."""
    if not _WIRE.fullmatch(text):
        return None
    try:
        return int(datetime.strptime(text, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC).timestamp())
    except ValueError:
        return None


def day(at: float) -> str:
    return datetime.fromtimestamp(int(at), UTC).strftime("%Y-%m-%d")


def month(at: float, first_day: int) -> tuple[str, int]:
    """The month an account's credit is counted in, which begins on its `first_day` (1 to 28): the day it
    began, and when the next one begins."""
    today = datetime.fromtimestamp(int(at), UTC).replace(hour=0, minute=0, second=0)
    begin = today.replace(day=first_day)
    if begin > today:
        begin = (begin.replace(day=1) - timedelta(days=1)).replace(day=first_day)
    following = (begin.replace(day=28) + timedelta(days=4)).replace(day=first_day)
    return begin.strftime("%Y-%m-%d"), int(following.timestamp())

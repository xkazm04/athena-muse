"""Time and ids, in one place so tests can pin them."""

from __future__ import annotations

import ctypes
import secrets
import sys
import time
from dataclasses import dataclass
from datetime import UTC, datetime


def now() -> datetime:
    """The wall clock, aware and in UTC; read through this module so a test or a fixture can pin it."""
    return datetime.now(UTC)


def now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def iso(when: datetime) -> str:
    """`when` as the wire writes a time: ISO 8601 UTC to the second, with a Z."""
    return when.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def parse_iso(text: str) -> datetime | None:
    """A wire time back as an aware datetime; None when it is not one."""
    try:
        when = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    return when if when.tzinfo is not None else when.replace(tzinfo=UTC)


def monotonic_ms() -> int:
    """A steady clock in milliseconds, for how long something took (never a wall-clock time). Read it
    through this module (`clock.monotonic_ms()`) so a test can pin it."""
    return int(time.monotonic() * 1000)


def awake_s() -> float:
    """Seconds this computer has been awake: a steady clock that stands still while it sleeps, for how long
    something may work (ADR 0103). Elsewhere than on Windows the steady clock itself does. Read it through
    this module so a test can pin it."""
    if sys.platform != "win32":
        return time.monotonic()
    count = ctypes.c_uint64()
    ctypes.WinDLL("kernel32").QueryUnbiasedInterruptTime(ctypes.byref(count))
    return count.value / 10_000_000


@dataclass(frozen=True)
class Moment:
    """One reading of the wall clock and of the time awake, to tell later how much of what passed was
    sleep."""

    wall: float
    awake: float


def moment() -> Moment:
    return Moment(now().timestamp(), awake_s())


def asleep_since(then: Moment) -> float:
    """How many of the seconds since `then` the computer slept. A wall clock set forward by hand reads as
    sleep; one set back is none."""
    here = moment()
    return max(0.0, (here.wall - then.wall) - (here.awake - then.awake))


def mint(prefix: str) -> str:
    """`<prefix>` + twelve hex digits."""
    return prefix + secrets.token_hex(6)

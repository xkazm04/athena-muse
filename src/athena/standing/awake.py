"""Keeping the computer awake while Athena works on a project (ADR 0103).

Nothing runs on a computer that sleeps, and most go to sleep by themselves when nobody has touched them for a
while. Athena holds that back only after the person said yes. They are asked once, before the first night's
work, and change it whenever they like (`keep_awake`); not having answered is no yes, and a no is kept.

With a yes it is held while a run works, or the checks of a signed merge, and for a night from
`awake_before_h` hours before it begins until nothing more can start in it. On battery it is never held."""

from __future__ import annotations

import logging
import threading
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from athena import clock, power
from athena.codes import said
from athena.contracts import AppEvent, AwakeState
from athena.errors import ApiError
from athena.runs import night as nights
from athena.standing import night

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

SETTING = "keep_awake"
#: What Windows lists beside the request.
WHY = "Athena is working on a project"
#: The looks kept, one a minute, and how long after the daemon was last seen awake the computer may have
#: fallen asleep.
LOOKS = 16
ASLEEP_WITHIN = timedelta(minutes=1)


@dataclass(frozen=True)
class Look:
    """How things stood at one look."""

    at: datetime
    plugged: bool
    held: bool


def wanted(daemon: Daemon) -> bool:
    """Whether she has something to stay awake for: work that is going, or a night, under way or coming,
    in which something can still start."""
    if daemon.runs.working():
        return True
    params = daemon.usage.params
    coming = nights.coming(
        clock.now().astimezone(),
        int(params.number("night_from_hour")),
        int(params.number("night_until_hour")),
        timedelta(hours=params.number("awake_before_h")),
    )
    return coming is not None and not daemon.runs.over(coming) and night.startable(daemon)


class Keeper:
    """Holds the one request, and remembers how the last looks stood."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._request: power.Request | None = None
        self._looks: deque[Look] = deque(maxlen=LOOKS)

    def start(self, daemon: Daemon) -> None:
        """Follows the setting from now on, wherever it is changed."""

        def heard(event: AppEvent) -> None:
            if event["type"] == "usage":
                self.look(daemon)

        daemon.events.listen(heard)

    def look(self, daemon: Daemon) -> None:
        """Keeps the computer awake, or lets it go, as things stand now."""
        if not power.available():
            return
        with self._lock:
            plugged = power.plugged_in()
            want = plugged and daemon.usage.params.get(SETTING) == "yes" and wanted(daemon)
            if want and self._request is None:
                try:
                    self._request = power.Request(WHY)
                except OSError as e:
                    log.warning("the computer could not be asked to stay awake (%s)", type(e).__name__)
            elif not want:
                self._let_go()
            self._looks.append(Look(clock.now(), plugged, self._request is not None))

    def _let_go(self) -> None:
        if self._request is not None:
            self._request.close()
            self._request = None

    def close(self) -> None:
        with self._lock:
            self._let_go()

    def held(self) -> bool:
        with self._lock:
            return self._request is not None

    def stood(self, at: datetime) -> Look | None:
        """How things stood when the computer fell asleep, `at` being when the daemon was last known awake;
        None when nobody had looked."""
        with self._lock:
            looks = [look for look in self._looks if look.at <= at + ASLEEP_WITHIN]
        return looks[-1] if looks else None


def answer(daemon: Daemon, agree: Any) -> None:
    """The person's yes or no."""
    if not isinstance(agree, bool):
        raise ApiError("bad_request", "agree is true or false")
    if not power.available():
        raise ApiError("bad_request", said("standing.awake.unavailable"))
    daemon.usage.params.set(SETTING, "yes" if agree else "no")
    daemon.usage.changed()


def state(daemon: Daemon) -> AwakeState:
    out: AwakeState = {
        "available": power.available(),
        "plugged": power.plugged_in(),
        "held": daemon.awake.held(),
    }
    given = daemon.usage.params.get(SETTING)
    if given == "yes" or given == "no":
        out["answer"] = "yes" if given == "yes" else "no"
    return out

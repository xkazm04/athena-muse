"""Keeping the computer awake while Athena works on a project (ADR 0103, 0107).

Nothing runs on a computer that sleeps, and most go to sleep by themselves when nobody has touched them for a
while. Athena holds that back only after the person said yes. They are asked once, before the first night's
work, and change it whenever they like (`keep_awake`); not having answered is no yes, and a no is kept.

With a yes it is held while a run works, or the checks of a signed merge, and for a night from
`awake_before_h` hours before it begins until nothing more can start in it. On battery it is never held.

Windows drops a request when somebody puts the computer to sleep (the lid, the power button) and tells nobody.
So a held one is taken anew every few minutes, and at the first look after any sleep.

It drops it too when a program switches the screen off, as some screen savers do, and pauses programs a few
seconds later. So a held one is taken anew the moment the screen goes dark. What the dark meant is known only
after that: when somebody put the computer to sleep she lets go, and holds nothing until the screen has been
lit for a while."""

from __future__ import annotations

import logging
import threading
from collections import deque
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any

from athena import clock, power
from athena.codes import said
from athena.contracts import AppEvent, AwakeState
from athena.contracts.projects import NightGapWhy
from athena.errors import ApiError
from athena.runs import night as nights
from athena.standing import night

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

SETTING = "keep_awake"
#: What Windows lists beside the request.
WHY = "Athena is working on a project"
#: The looks kept, one a minute: a routine may go on for hours after a sleep before its cause is asked for.
#: That is asked only of a sleep of some minutes, and meanwhile the wall clock may be set right by seconds.
LOOKS = 240
SLEPT_S = 60.0
#: For how long a dark screen may be why the computer falls asleep.
DARK_COUNTS_S = 60.0
#: How long awake a request is trusted before it is taken anew, and how far the two clocks may stand apart
#: before that is sleep.
RENEW_S = 180.0
CLOCKS_S = 1.0
#: The seconds after the screen went dark at which it is taken anew once more: Windows may drop requests until
#: the computer really sleeps, one or two seconds later. And how near the dark its reason is written down.
DARK_S = (0.2, 1.0, 2.0, 4.0, 8.0)
NEAR = timedelta(seconds=3)
#: How long the screen is lit before somebody is back. It lights up by itself too, for the plug or a notice
#: (up to 26 seconds were seen), and a lock screen that nobody signs in to is dark again after 31.
BACK_S = 28.0


@dataclass(frozen=True)
class Look:
    """How things stood at one look."""

    when: clock.Moment
    plugged: bool
    held: bool
    #: What the dark meant that had just come; when somebody put the computer to sleep, until they are back.
    dark: power.WhyDark | None = None


def wanted(daemon: Daemon) -> bool:
    """Whether she has something to stay awake for: work that is going, or a night, under way or coming,
    in which something can still start."""
    if daemon.runs.working() or daemon.runs.owes() or daemon.swarms.working():
        return True
    params = daemon.usage.params
    first, last, always = nights.hours(params)
    now, soon = clock.now().astimezone(), timedelta(hours=params.number("awake_before_h"))
    coming: list[str | None]
    if always:  # one night follows the other at once: this one may be over and the next one near
        coming = [nights.night_of(at, first, last, always) for at in (now, now + soon)]
    else:
        coming = [nights.coming(now, first, last, soon)]
    open_ = [one for one in coming if one is not None and not daemon.runs.over(one)]
    return bool(open_) and night.startable(daemon)


class Keeper:
    """Holds the one request, and remembers how the last looks stood."""

    def __init__(self) -> None:
        self._looking = threading.Lock()  # one look after the other; the dark waits for none
        self._lock = threading.Lock()
        self._request: power.Request | None = None
        self._former: power.Request | None = None  # from before the dark, until it is known what that meant
        self._taken = clock.moment()
        self._looks: deque[Look] = deque(maxlen=LOOKS)
        self._stands: tuple[bool, bool, object] | None = None  # as the windows were last told
        self._watches: list[power.Watch] = []
        self._dark: clock.Moment | None = None  # since when the screen is dark
        self._why: power.WhyDark | None = None  # and what that meant, once it is known
        self._lights = 0  # how often it was lit again
        self._down = False  # somebody put the computer to sleep, and nobody has been back
        self._shut: bool | None = None  # the lid, once it was told
        self._over = threading.Event()

    def start(self, daemon: Daemon) -> None:
        """Follows the setting from now on, wherever it is changed."""
        if power.available():  # what a window is told until the first look
            self._stands = (power.plugged_in(), False, daemon.usage.params.get(SETTING))

        def heard(event: AppEvent) -> None:
            if event["type"] == "usage":
                self.look(daemon)

        daemon.events.listen(heard)

    def watch(self, daemon: Daemon) -> None:
        """Hears of the screen and the lid from now on, until `close`."""
        if not power.available():
            return
        try:
            self._watches.append(
                power.Watch(power.SCREEN, lambda state: self._screen(daemon, dark=state == 0))
            )
            self._watches.append(power.Watch(power.LID, lambda state: self._lid(shut=state == 0)))
        except OSError as e:
            log.warning("Windows does not tell of the screen or the lid (%s)", type(e).__name__)

    def look(self, daemon: Daemon) -> None:
        """Keeps the computer awake, or lets it go, as things stand now, and tells the windows of a change."""
        if not power.available():
            return
        with self._looking:
            plugged, given = power.plugged_in(), daemon.usage.params.get(SETTING)
            work = plugged and given == "yes" and wanted(daemon)
            with self._lock:
                if self._over.is_set():
                    return
                # held as the windows were last told, but not now: one that asked meanwhile was told no
                told = self._stands is not None and self._stands[1]
                lost = told and (self._request is None or self._slept())
                if work and not self._down:
                    self._hold()
                else:
                    self._let_go()
                self._note(clock.moment(), plugged)
                before, self._stands = self._stands, (plugged, self._request is not None, given)
                changed = lost or before != self._stands
        if changed:
            daemon.events.publish({"type": "standing_changed"})

    def _hold(self) -> None:
        """Takes the request, or takes it anew when the one held may be gone."""
        fresh = clock.awake_s() - self._taken.awake < RENEW_S and not self._slept()
        if self._request is None or not fresh:
            self._end(self._take())

    def _take(self) -> power.Request | None:
        """Takes the request, and answers the one held until now, for the caller to end: with none in between
        the computer could fall asleep."""
        had, self._request = self._request, None
        try:
            self._request, self._taken = power.Request(WHY), clock.moment()
        except OSError as e:
            log.warning("the computer could not be asked to stay awake (%s)", type(e).__name__)
        return had

    def _slept(self) -> bool:
        """Whether the computer slept since the request was taken."""
        return clock.asleep_since(self._taken) > CLOCKS_S

    def _let_go(self) -> None:
        self._end(self._request)
        self._end(self._former)
        self._request = self._former = None

    @staticmethod
    def _end(request: power.Request | None) -> None:
        if request is not None:
            request.close()

    def _note(self, when: clock.Moment, plugged: bool) -> None:
        """Keeps how things stand, with the dark that came less than a minute before."""
        new = self._dark is not None and when.awake - self._dark.awake < DARK_COUNTS_S
        dark: power.WhyDark | None = "sleep" if self._down else self._why if new else None
        self._looks.append(Look(when, plugged, self._request is not None, dark))

    # --- the screen and the lid (ADR 0107) ------------------------------------------------------------

    def _agreed(self) -> bool:
        """Whether the answer was yes at the last look. Without one nothing is held, and nothing is read."""
        return self._stands is not None and self._stands[2] == "yes"

    def _screen(self, daemon: Daemon, *, dark: bool) -> None:
        """The screen went dark, or it is lit again. Nothing is new when it is only dimmed, or told twice."""
        with self._lock:
            if dark == (self._dark is not None):
                return
            if not dark:
                self._dark = None
                self._lights += 1
                self._end(self._former)
                self._former = None
                if self._down:
                    back = threading.Timer(BACK_S, self._back, (daemon, self._lights))
                    back.name, back.daemon = "awake-back", True
                    back.start()
                return
            self._dark, self._why = clock.moment(), None
            if not self._agreed():
                return
            if self._request is not None:
                self._former = self._take()  # before anything is read: there are only seconds
            threading.Thread(
                target=self._in_the_dark, args=(self._dark,), name="awake-dark", daemon=True
            ).start()

    def _back(self, daemon: Daemon, light: int) -> None:
        """Somebody is back, when the screen is still lit. She looks at once: the next look may be a minute
        away, and the screen dark again by then."""
        with self._lock:
            if self._over.is_set() or self._dark is not None or self._lights != light:
                return
            self._down = False
        self.look(daemon)

    def _in_the_dark(self, dark: clock.Moment) -> None:
        """The first seconds after the screen went `dark`: reads what it meant, and takes a held request anew
        until it must hold."""
        waited = 0.0
        for after in DARK_S:
            if self._over.wait(after - waited):
                return
            waited = after
            why = self._why or self._read(dark, last=after == DARK_S[-1])
            with self._lock:
                if self._dark is not dark:
                    return  # it is lit, or dark once more
                if why == "sleep":
                    self._put_to_sleep(dark)
                    return
                if why is not None and self._why is None:
                    self._why = why
                    self._note(dark, power.plugged_in())
                if why == "else":  # what was meant is not known: the one from before, as Windows has it
                    if self._former is not None:
                        self._end(self._request)
                        self._request, self._former = self._former, None
                    return
                if self._request is not None or self._former is not None:  # she has not let go meanwhile
                    self._end(self._take())
        with self._lock:
            if self._dark is dark:
                self._end(self._former)
                self._former = None

    def _read(self, dark: clock.Moment, *, last: bool) -> power.WhyDark | None:
        """What the dark meant; None while nothing is written. That it cannot be read counts at the `last`
        try."""
        try:
            return power.why_dark(datetime.fromtimestamp(dark.wall, UTC), NEAR)
        except OSError as e:
            log.info("why the screen went dark cannot be read (%s)", e)
            return "else" if last else None

    def _lid(self, *, shut: bool) -> None:
        """The lid was shut or opened. Shut over a lit screen, the dark comes after it, and tells; over a dark
        one none follows. How it stands at the start is nobody's act: beside a second screen it may be shut
        all day."""
        with self._lock:
            before, self._shut = self._shut, shut
            act = shut and before is False and self._dark is not None
            if act and self._agreed() and power.lid_sleeps():
                self._put_to_sleep(clock.moment())

    def _put_to_sleep(self, when: clock.Moment) -> None:
        """Somebody put the computer to sleep: she lets go, until they are back."""
        self._down = True
        self._let_go()
        self._note(when, power.plugged_in())

    # --- the end, and what others ask -----------------------------------------------------------------

    def close(self) -> None:
        self._over.set()
        with self._lock:
            self._let_go()
            watches, self._watches = self._watches, []
        for watch in watches:  # without the lock: Windows waits for what it is telling just now
            watch.close()

    def held(self) -> bool:
        """Whether the computer is kept awake now; not said of a request that went through a sleep."""
        with self._lock:
            return self._request is not None and not self._slept()

    def slept_why(self) -> NightGapWhy:
        """Why the computer slept last, for more than a minute, asked once it is awake: by how things stood
        at the last look before that."""
        with self._lock:
            before = [look for look in self._looks if clock.asleep_since(look.when) > SLEPT_S]
        if not before:
            return "slept"
        last = before[-1]
        if last.dark == "sleep":
            return "put"
        if last.held:
            return "screen" if last.dark == "program" else "kept"
        return "slept" if last.plugged else "battery"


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

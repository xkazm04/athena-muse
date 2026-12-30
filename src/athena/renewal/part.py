"""When Athena renews herself: the person's yes, the looks, the wait for work to end, and the going on after
it.

The yes is one row, for one address and one folder, and `answer` is its only writer: `POST /renewal`, which
the window alone can send. What was found is another row (`KEPT`). Whatever happens in between is not kept: a
start in the middle of a try or a wait begins it again.

`tick` does one thing at a time on one thread. From `waiting` on `holds` is true, and every part that begins
work by itself asks it first."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import os
import threading
from collections.abc import Callable
from datetime import datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Any, Literal, cast

from athena import clock
from athena.codes import Said, said
from athena.contracts import VERSION, Phrase, RenewalBody, RenewalView
from athena.engine.cli import which
from athena.errors import ApiError
from athena.renewal import at_sign_in
from athena.renewal.checkout import SHORT, Checkout, CheckoutError, Unreached, shown
from athena.renewal.order import FOLDER, Desk
from athena.renewal.trial import Failed, Later, Stopped, Trial

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: The person's yes: {"origin", "root", "since"}. Read and written here alone.
YES = "renewal_yes"
#: What the looks found and the last renewal came to.
KEPT = "renewal_kept"
#: The process of the shell that started this service, when it stands aside for a renewal (`daemon.rs`).
SHELL_ENV = "ATHENA_RENEWS"
TICK_S = 5.0
#: While the helper is at work, or the person pressed.
SOON_S = 1.0
#: A conversation or a voice that is live when the wait is over gets this much more.
LIVE_MORE = timedelta(minutes=10)
#: So often a version is tried when its try could not be finished, for want of a network or of time.
TRIES = 5
#: So often her folder may refuse to move before that version is left alone, or she would start again for
#: nothing.
REFUSALS = 3
#: A helper that was cut off is started again so often (`BEGINS` in the script).
BEGINS = 6
#: How often a computer that speaks a newer language makes her look out of turn.
WIRE_S = 300.0
#: How long the open connections of the windows may hold the end of the service.
END_S = 5
#: A renewal that took longer than this was cut off, and what it kept from running is told as ever (ADR 0051).
LONG = timedelta(hours=1)

#: What the helper gave up for, as the person reads it.
_WHY = {
    "refused": "renewal.refused",
    "closed": "renewal.closed",
    "packages": "renewal.back_packages",
    "start": "renewal.back_start",
}


class Renewal:
    def __init__(self) -> None:
        self._daemon: Daemon | None = None
        self._one = threading.Lock()  # one tick at a time
        self._stop = threading.Event()  # ends a try
        self._closing = False
        self._pressed = False
        self._phase: Literal["trying", "waiting"] | None = None
        self._until: datetime | None = None
        self._not_before = 0.0  # no look by itself until then, in seconds awake
        self._wire_after = 0.0  # and none because of another computer until then
        self._after: tuple[datetime, datetime] | None = None  # the renewal this start came out of
        self._version: str | None = None
        self._counts: bool | None = None  # whether the yes counted when that was last asked
        self.root = Path(__file__).resolve().parents[3]
        #: Ends the service as a shutdown does; `server.serve` gives it.
        self.end: Callable[[], None] | None = None

    def bind(self, daemon: Daemon) -> None:
        self._daemon = daemon
        order = self._desk().read() if daemon.data_dir is not None else None
        since = clock.parse_iso(str(order.get("at", ""))) if order else None
        if since is not None and clock.now() - since < LONG:
            self._after = (since, clock.now())

    # --- what others ask ------------------------------------------------------------------------------

    def holds(self) -> bool:
        """Whether nothing is to begin by itself now: she is about to start again, or has just."""
        return self._phase == "waiting" or self._ordered() is not None

    def renews(self) -> bool:
        """Whether she is to stay, and to come back: the yes stands for the folder and the address there
        are."""
        if self._counts is None:
            self._settle_start()
        return bool(self._counts)

    def _settle_start(self, *, again: bool = False) -> None:
        """Asks anew whether the yes counts, and has Windows start her, or not, to match."""
        counts = self._agreed() and self._shell() > 0 and os.environ.get("ATHENA_PACKAGED") != "1"
        self._counts = counts and self._stands(self._checkout().address()) is None
        at_sign_in.reconcile(self._need(), self.root, self._counts, again=again)

    def came_from(self) -> bool:
        """Whether this start is part of a renewal, so that nobody is told that something was missed."""
        return self._after is not None

    def cut_off(self) -> bool:
        """Whether what an earlier start left open was ended by a renewal: asked while she opens."""
        return self._ordered() is not None

    @property
    def version(self) -> str:
        """What runs: the commit it was started on, or the number of an installed copy."""
        if self._version is None:
            self._version = VERSION
            if (self.root / ".git").exists() and os.environ.get("ATHENA_PACKAGED") != "1":
                try:
                    self._version = self._checkout().head()[:SHORT]
                except CheckoutError:
                    log.info("which version runs could not be read")
        return self._version

    # --- the rows -------------------------------------------------------------------------------------

    def _row(self, key: str) -> dict[str, Any]:
        try:
            found = json.loads(self._need().settings.get(key) or "{}")
        except ValueError:
            return {}
        return found if isinstance(found, dict) else {}

    def _keep(self, **changed: Any) -> None:
        """Changes what is kept; None takes a part out. The windows read again."""
        with self._need().store.tx():
            row = {**self._row(KEPT), **changed}
            self._need().settings.set(KEPT, json.dumps({k: v for k, v in row.items() if v is not None}))
        self._tell()

    def _tell(self) -> None:
        self._need().events.publish({"type": "renewal"})

    def _agreed(self) -> bool:
        """Whether there is a yes at all, for whatever address."""
        return bool(self._row(YES))

    # --- whether she can ------------------------------------------------------------------------------

    def _why_not(self) -> Said | None:
        """Why she cannot renew herself as she is."""
        daemon = self._need()
        if os.environ.get("ATHENA_PACKAGED") == "1":
            return said("renewal.packaged")
        if (why := self._checkout().why_not()) is not None:
            return why
        if daemon.data_dir is None or not self._shell():
            return said("renewal.no_shell")
        return said("renewal.local_only") if daemon.settings.local_only() else None

    def _shell(self) -> int:
        given = os.environ.get(SHELL_ENV, "")
        return int(given) if given.isascii() and given.isdigit() else 0

    def _stands(self, address: str) -> Said | None:
        """Why the yes there is does not count here: it was for another address, or another folder."""
        yes = self._row(YES)
        same = yes.get("origin") == shown(address) and yes.get("root") == str(self.root)
        return None if same else said("renewal.other_address")

    # --- the route ------------------------------------------------------------------------------------

    def view(self) -> RenewalView:
        # First: what it came to is written down before the order goes, so without one `kept` has it.
        under_way = self._need().data_dir is not None and self._desk().read() is not None
        kept, on = self._row(KEPT), self._agreed()
        out: RenewalView = {"state": "off", "on": on, "version": self.version}
        checkout, why = self._checkout(), self._why_not()
        address = checkout.address() if os.environ.get("ATHENA_PACKAGED") != "1" else ""
        if address and shown(address):
            out["origin"] = shown(address)
        for name in ("newer", "commits", "what", "looked", "since", "was"):
            if name in kept:
                cast("dict[str, Any]", out)[name] = kept[name]
        if on and why is None:
            why = self._stands(address)
        if under_way:
            out["state"] = "switching"  # until what it came to is taken, too
            return out
        if why is not None:
            out["state"] = "cannot"
            return _because(out, why.code, why.text)
        if not on:
            return out
        if self._phase is not None:
            out["state"] = self._phase
            if self._phase == "waiting" and self._until is not None:
                out["until"] = clock.iso(self._until)
            return out
        out["state"] = "current"
        code, text = kept.get("code"), kept.get("reason", "")
        if "newer" in kept:
            if code:  # without one it was only just found
                failed = kept.get("failed") == kept.get("commit") and "stuck" not in kept
                out["state"] = "failed" if failed else "held"
        elif "waits" in kept:  # she stands, and what she had stopped did not go on
            code, text = kept["waits"]["code"], kept["waits"]["text"]
        elif (alone := at_sign_in.problem(self._need())) is not None:
            code, text = alone.code, alone.text
        return _because(out, code, text) if code else out

    def answer(self, body: RenewalBody) -> RenewalView:
        """What the person says of it in the window."""
        on, now = body.get("on"), body.get("now")
        if (on is None) == (now is None) or not all(isinstance(x, bool | None) for x in (on, now)):
            raise ApiError("bad_request", said("renewal.say_what"))
        daemon = self._need()
        if on is False:
            daemon.settings.set(YES, "")
            self._stop.set()  # a try ends, and a wait is over with the next look
            self._release()
            self._settle_start()
        elif on:
            if (why := self._why_not()) is not None:
                raise ApiError("bad_request", why)
            address = shown(self._checkout().address())
            if not address or body.get("origin") != address:
                raise ApiError("bad_request", said("renewal.read_again"))
            yes = {"origin": address, "root": str(self.root), "since": clock.now_iso()}
            daemon.settings.set(YES, json.dumps(yes))
            self._not_before = 0.0
            self._settle_start(again=True)
        elif now:
            if not self._agreed():
                raise ApiError("bad_request", said("renewal.off_now"))
            self._pressed = True
        self._tell()
        return self.view()

    # --- the loop -------------------------------------------------------------------------------------

    async def watch(self) -> None:
        daemon = self._need()
        if daemon.data_dir is not None and self._shell() and self._why_not_ever() is None:
            await asyncio.to_thread(self._desk().running, self._shell())
            with contextlib.suppress(Exception):
                await asyncio.to_thread(self._settle_start, again=self._agreed())
        while True:
            try:
                await asyncio.to_thread(self.tick)
            except Exception as e:
                log.warning("a look at a renewal broke (%s)", type(e).__name__, exc_info=True)
            await asyncio.sleep(SOON_S if self._pressed or self._ordered() is not None else TICK_S)

    def _why_not_ever(self) -> Said | None:
        return (
            self._checkout().why_not()
            if os.environ.get("ATHENA_PACKAGED") != "1"
            else said("renewal.packaged")
        )

    def shutdown(self) -> None:
        """A try ends with her, and begins again with the next look."""
        self._closing = True
        self._stop.set()

    def tick(self) -> None:
        """One look at where a renewal stands, and what is to be done now."""
        if self._need().data_dir is None or self._closing:
            return
        with self._one:
            if self._desk().read() is not None:
                self._follow()
                return
            if not self._agreed() or self._need().settings.local_only():
                self._release()
                return
            if self._phase == "waiting":
                self._wait()
                return
            pressed, self._pressed = self._pressed, False
            wire = clock.awake_s() >= self._wire_after and self._behind()
            if not (pressed or wire or clock.awake_s() >= self._not_before):
                return  # git is asked only when a look is due
            if wire:
                self._wire_after = clock.awake_s() + WIRE_S
            self._settle_start()  # the address may be another one by now, or node's place
            if self._why_not() is not None:
                self._not_before = clock.awake_s() + self._number("update_look_min") * 60
                return
            address = self._checkout().address()
            if (why := self._stands(address)) is not None:
                log.info("a renewal waits: %s", why.text)
                self._not_before = clock.awake_s() + self._number("update_look_min") * 60
                return
            self._stop.clear()
            if not self._agreed():  # taken back between the two
                return
            if self._look(address):
                self._try(at_once=pressed or wire)

    # --- 1. recognise ---------------------------------------------------------------------------------

    def _look(self, address: str) -> bool:
        """Asks for the newest version. True when there is one she could go to."""
        checkout = self._checkout()
        self._not_before = clock.awake_s() + self._number("update_look_min") * 60
        try:
            commit = checkout.fetch(address)
            newer = checkout.look(commit)
        except Unreached as e:
            log.info("no newer version could be asked for (%s)", e)
            row = self._row(KEPT)
            if "newer" in row and row.get("failed") != row.get("commit"):
                self._held(said("renewal.not_reached"), looked=clock.now_iso())
            else:
                self._keep(looked=clock.now_iso())
            return False
        if newer is None and self._row(KEPT).get("stuck") == commit:
            self._keep(looked=clock.now_iso())  # she did not get back from it: a person has to look
            return False
        if newer is None:
            none = dict.fromkeys(("newer", "commit", "commits", "what", "reason", "code"))
            self._keep(**none, looked=clock.now_iso())
            return False
        row = self._row(KEPT)
        found = {
            "newer": commit[:SHORT],
            "commit": commit,
            "commits": newer.count,
            "what": list(newer.titles),
            "looked": clock.now_iso(),
        }
        if row.get("failed") == commit:
            self._keep(**found, stuck=None)
            return False
        self._keep(**found, reason=None, code=None, stuck=None)
        if newer.held is not None:
            self._held(newer.held)
        return newer.held is None

    def _held(self, why: Said, **more: Any) -> None:
        self._keep(reason=why.text, code=why.code, **more)

    def _behind(self) -> bool:
        """Whether another computer of the person's speaks a newer language, so the two cannot work
        together."""
        from athena.peer.registry import WIRE  # here: most starts never ask it

        peers = self._need().peers
        if peers is None:
            return False
        return any(peers.presence.said(row.peer_id).get("wire", 0) > WIRE for row in peers.registry.rows())

    # --- 2. try it apart ------------------------------------------------------------------------------

    def _try(self, *, at_once: bool) -> None:
        row = self._row(KEPT)
        commit = str(row["commit"])
        hours = self._number("update_every_h")
        last = clock.parse_iso(str(row.get("since", "")))
        if not at_once and last is not None and timedelta(0) <= clock.now() - last < timedelta(hours=hours):
            self._held(said("renewal.lately", n=int(hours) if hours == int(hours) else hours))
            return
        if row.get("ready") != commit:
            tried = row.get("tried", {}).get(commit, 0)
            if tried >= TRIES:
                self._fail(
                    commit, Said(str(row.get("last", "")), row["last_code"]) if "last_code" in row else None
                )
                return
            self._keep(tried={commit: tried + 1})
            self._phase = "trying"
            self._tell()
            try:
                self._trial().run(commit)
            except Stopped:
                self._phase = None
                self._keep(tried={commit: tried} if not self._closing else {commit: tried + 1})
                return
            except Failed as e:
                self._phase = None
                self._fail(commit, e.why)
                return
            except Later as e:
                self._phase = None
                self._held(e.why, last=e.why.text, last_code=e.why.code)
                return
            except BaseException:
                self._phase = None
                self._tell()
                raise
            self._keep(ready=commit, tried=None, last=None, last_code=None)
        if not self._agreed():
            self._phase = None
            self._tell()
            return
        self._phase = "waiting"
        self._until = clock.now() + timedelta(minutes=self._number("update_wait_min"))
        log.info("a newer version is ready (%s)", commit[:SHORT])
        self._tell()
        self._wait()

    def _fail(self, commit: str, why: Said | None) -> None:
        why = why or said("renewal.try_cut_off")
        log.warning("the version %s is not taken: %s", commit[:SHORT], why.text)
        self._keep(
            failed=commit, reason=why.text, code=why.code, ready=None, tried=None, last=None, last_code=None
        )

    # --- 3. wait --------------------------------------------------------------------------------------

    def _wait(self) -> None:
        """Goes on with the switch once nothing works any more, or the time for that is over."""
        assert self._until is not None
        if self._works():
            now = clock.now()
            if now < self._until or (now < self._until + LIVE_MORE and self._live()):
                return
        self._switch()

    def _live(self) -> bool:
        """The person is talking with her now."""
        daemon = self._need()
        return bool(daemon.busy.chats()) or daemon.voice.realtime.talking()

    def _works(self) -> bool:
        from athena.fill import run as fill  # here: they are built on the daemon
        from athena.pages import run as pages
        from athena.swarm import here

        daemon = self._need()
        return (
            self._live()
            or daemon.busy.any_running()
            or daemon.spend.calling()
            or daemon.runs.working()
            or here.working(daemon)
            or bool(daemon.routines.claims())
            or pages.working(daemon)
            or fill.working(daemon)
        )

    def _release(self) -> None:
        """No renewal is at hand any more: what begins by itself may."""
        if self._phase == "waiting":
            self._phase, self._until = None, None
            self._tell()

    # --- 4. switch ------------------------------------------------------------------------------------

    def _switch(self) -> None:
        checkout, desk = self._checkout(), self._desk()
        commit = str(self._row(KEPT).get("ready", ""))
        node = which("node")
        # Some time has passed since the look: whether she still may, and still can, is asked again.
        if self._why_not() is not None or self._stands(checkout.address()) is not None:
            self._release()
            return
        newer = checkout.look(commit) if commit else None
        why = said("renewal.no_tools", name="node") if node is None else newer.held if newer else None
        if newer is None or node is None or why is not None or self.end is None:
            self._release()
            if why is not None:
                self._held(why)
            return
        whole, before = checkout.whole(commit), checkout.head()
        desk.running(self._shell())
        desk.write(self.root, before, commit, "whole" if whole else "light")
        with self._need().store.tx():  # the last word before nothing can be taken back
            if not self._agreed():
                desk.drop()
                self._release()
                return
        desk.hold()
        if not desk.launch(node):
            desk.drop()
            self._release()
            self._held(said("renewal.no_helper"))
            return
        log.info("she renews herself from %s to %s", before[:SHORT], commit[:SHORT])
        self._phase, self._until = None, None
        self._closing = True
        self._tell()
        self._need().runs.renew()
        self.end()

    # --- 5. go on -------------------------------------------------------------------------------------

    def _ordered(self) -> dict[str, Any] | None:
        """The renewal that is under way."""
        if self._need().data_dir is None:
            return None
        order = self._desk().read()
        return order if order is not None and not order.get("ended") else None

    def _follow(self) -> None:
        """Under a renewal: takes what it came to, or has one that was cut off gone on with."""
        desk = self._desk()
        order = desk.read()
        if order is None:
            return
        ended = order.get("ended")
        if not ended:
            if desk.working():
                return
            if order["step"] == "ending":  # nothing was moved: it is as if it had not begun
                desk.drop()
                self._go_on()
                self._tell()
                return
            node = which("node")
            if int(order.get("begun", 0)) >= BEGINS:  # it breaks each time: what runs is what it came to
                ended = "done" if str(order["to"]).startswith(self.version) else "failed"
            elif node is None or not desk.launch(node):
                log.warning("a renewal that was cut off could not be gone on with")
                return
            else:
                return
        self._take(order, ended)
        desk.drop()
        self._tell()
        self._go_on()

    def _take(self, order: dict[str, Any], ended: str) -> None:
        to, now = str(order["to"]), clock.now_iso()
        if ended == "done":
            self._keep(stuck=None)
            gone = dict.fromkeys(
                (
                    "newer",
                    "commit",
                    "commits",
                    "what",
                    "reason",
                    "code",
                    "ready",
                    "tried",
                    "failed",
                    "refused",
                )
            )
            self._keep(**gone, since=now, was=str(order["from"])[:SHORT])
            return
        if ended == "refused":
            closed = order.get("why") == "closed"
            times = int(self._row(KEPT).get("refused", 0)) + (0 if closed else 1)
            if times >= REFUSALS:
                self._keep(refused=None)
                self._fail(to, said("renewal.stuck_there"))
                return
            self._keep(refused=times or None)
            self._held(said(_WHY[str(order.get("why", "refused"))]))
            return
        if ended == "stuck":
            why = said("renewal.stuck")
        elif order.get("unrestored"):
            why = said("renewal.back_no_data")
        elif order.get("lost"):
            why = said("renewal.back_data", file=str(order["lost"]))
        else:
            why = said(_WHY.get(str(order.get("why")), "renewal.back_start"))
        # The data can be the copy from before, which knows nothing of the newer version: all of it is said
        # again.
        # `failed` says that the version from before runs, so a way back that was not finished is `held`.
        unfinished = ended == "stuck" or bool(order.get("unrestored"))
        self._keep(newer=to[:SHORT], commit=to, stuck=to if unfinished else None)
        self._fail(to, why)

    def _go_on(self) -> None:
        """What she had stopped begins again, once."""
        waits = self._need().runs.go_on()
        self._keep(waits=None if waits is None else {"text": waits.text, "code": waits.code})

    # --- its parts ------------------------------------------------------------------------------------

    def _need(self) -> Daemon:
        if self._daemon is None:
            raise ApiError("bad_request", "nothing can be renewed here")
        return self._daemon

    def _number(self, name: str) -> float:
        return self._need().usage.params.number(name)

    def _desk(self) -> Desk:
        data = self._need().data_dir
        assert data is not None
        return Desk(data.resolve())

    def _checkout(self) -> Checkout:
        data = self._need().data_dir
        return Checkout(self.root, (data or Path.home()).resolve() / "no-hooks")

    def _trial(self) -> Trial:
        data = self._desk().data
        return Trial(self._checkout(), data, data / FOLDER, self._stop)


def _because(view: RenewalView, code: Phrase | None, text: str) -> RenewalView:
    if code:
        view["reason"], view["reason_code"] = text, code
    return view

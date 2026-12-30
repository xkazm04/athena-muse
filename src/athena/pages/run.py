"""Making a page from the signature to the day it is used, and the only place that calls the steps (ADR
0179). It begins by itself when the person signs.

The first records are waited for, then the page is written. Its scene is drawn and its look is chosen beside
it, and neither is waited for. The window opens the page unseen (`trying`): once it opens, nothing is thrown,
every place comes up and the signed figures are right, it may take the place of the plain view. Behind it the
window looks it over and uses it, and what is found is mended, at most `page_mends` times. A mend that makes
it worse is thrown away. The window alone puts a version in use, when nobody types and nothing is open
(`use`).

Each step is kept when it ends (`runs`). While the window has its part nothing runs here, so a window that
goes away in the middle costs nothing: the next one is told the same."""

from __future__ import annotations

import json
import logging
import sqlite3
import threading
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Literal, cast

from athena import admission, clock
from athena import engine as engine_mod
from athena.calls import Call
from athena.codes import phrase, sentence
from athena.contracts import (
    PageActed,
    PageAtWork,
    PageCheckedBody,
    PageFinding,
    PagePromise,
    PagesAtWork,
    PageView,
    Phrase,
    PhraseValue,
)
from athena.engine import EngineError
from athena.engine.cli import CallLimits
from athena.fill import run as fill
from athena.fill import state as filled
from athena.keys import KeyStore
from athena.own import figures, kinds, past, sets
from athena.pages import plain, runs, store, versions, wish
from athena.pages import promise as promised
from athena.pages import write as writer
from athena.spend import Budget
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: So long the first records are waited for; what comes later is on the page all the same.
FILL_WAIT_S = 90.0
#: So often a window may fail to tell whether the page opens, before the person is asked to try again.
TRIES = 3

Part = Literal["page", "scene", "theme"]

#: Starts the work; a test puts one that works at once.
RUNNER: Callable[[Callable[[], None]], threading.Thread | None]


def _thread(work: Callable[[], None]) -> threading.Thread:
    out = threading.Thread(target=work, name="athena-page", daemon=True)
    out.start()
    return out


RUNNER = _thread


@dataclass
class _Live:
    stop: threading.Event
    thread: threading.Thread | None = None
    #: Something new to do came while it was about to end.
    again: bool = False


#: What runs now, by project and part. A run that says "running" and is not here waits for the window, or
#: ended with the app.
_live: dict[tuple[int, str, Part], _Live] = {}
_lock = threading.Lock()


class _Over(Exception):
    """The project or this run is gone, stopped or another one's: nothing more is written."""


def engine_for(daemon: Daemon, space_id: str) -> engine_mod.Engine:
    """The engine these calls run on (a seam for tests)."""
    return engine_mod.for_daemon(daemon, KeyStore(daemon.data_dir), space_id=space_id)


# --- what the person and the window do ------------------------------------------------------------------


def sign(daemon: Daemon, space_id: str, promise: PagePromise | None) -> None:
    """The page is written from here on; called by the build-up when it is signed, inside its transaction."""
    _anew(daemon, space_id, promise, 0)


def write(daemon: Daemon, space_id: str, *, anew: bool = False) -> PageView:
    """Begins the first page, or a whole new one (`anew`), or goes on where one stopped, and answers at once;
    what comes of it is told by `page_changed`. While one is being made a second press begins nothing."""
    with daemon.store.tx():
        now, used = runs.get(daemon.store, space_id), versions.used(daemon, space_id)
        if now is not None and now.state in ("stopped", "failed") and not anew:
            now.state, now.ended = "running", None
            now.body.update(failed=None, since=clock.now_iso(), tries=0)
            runs.put(daemon.store, space_id, now)
        elif (now is None or now.state != "running") and (anew or used is None):
            if sets.has(daemon.store, space_id):
                held = used["promise"] if used else now.body["promise"] if now else None
                _anew(daemon, space_id, held, used["n"] if used else 0, anew=anew)
    _go_on(daemon, space_id)
    _say(daemon, space_id)
    return store.view(daemon, space_id)


def stop(daemon: Daemon, space_id: str) -> PageView:
    """Ends what runs; what is shown stands, and what was made so far stays for the next try."""
    with daemon.store.tx():
        now = runs.get(daemon.store, space_id)
        if now is not None and now.state == "running":
            now.state, now.ended = "stopped", clock.now_iso()
            runs.put(daemon.store, space_id, now)
    for live in _mine(daemon, space_id):
        live.stop.set()
    _say(daemon, space_id)
    return store.view(daemon, space_id)


def use(daemon: Daemon, space_id: str, n: int) -> PageView:
    """Shows version `n`. When the person chose one that is not of the run, the run ends with it."""
    with daemon.store.tx():
        before = versions.used(daemon, space_id)
        versions.use(daemon, space_id, n)
        now, used = runs.get(daemon.store, space_id), versions.used(daemon, space_id)
        if now is not None and used is not None:
            body = now.body
            if runs.theirs(body, used["n"]):
                _theirs(daemon, space_id)
                return store.view(daemon, space_id)
            if n in body["ours"]:
                if body["ready"] is not None and body["ready"] <= n:
                    body["ready"] = None
                if before is not None and before["n"] != n:
                    body["line"] = versions.changes(daemon, space_id)[0]["n"]
                    wish.used(daemon, space_id, body)
            runs.put(daemon.store, space_id, now)
    return store.view(daemon, space_id)


def undo(daemon: Daemon, space_id: str, n: int) -> PageActed:
    """Takes line `n` back. When that brings an older page back, the run ends with it."""
    with daemon.store.tx():
        back = store.undo(daemon, space_id, n)
        now, used = runs.get(daemon.store, space_id), versions.used(daemon, space_id)
        ends = now is not None and used is not None and runs.theirs(now.body, used["n"])
        if ends:
            _theirs(daemon, space_id)
    if ends:
        _say(daemon, space_id)
    return back


def _theirs(daemon: Daemon, space_id: str) -> None:
    """The person chose the page that is shown: nothing of the run takes its place, and no more is spent."""
    with daemon.store.tx():
        now = runs.get(daemon.store, space_id)
        if now is not None:
            now.body["ready"] = None
            if now.state == "running":
                now.state, now.ended = "done", clock.now_iso()
            runs.put(daemon.store, space_id, now)
    for live in _mine(daemon, space_id):
        live.stop.set()


def at_work(daemon: Daemon) -> PagesAtWork:
    """Every page that is being written, for the window that is open: it tries them, whatever the person looks
    at. What the app was closed on goes on now."""
    out: list[PageAtWork] = []
    for space_id, _ in runs.running(daemon.store):
        if not admission.admitted(daemon, space_id):
            continue
        _go_on(daemon, space_id)
        view = store.view(daemon, space_id)
        if "run" in view:
            out.append(
                {
                    "space_id": space_id,
                    "language": view["own"]["language"],
                    "shown": view["version"]["n"] if "version" in view else 0,
                    "run": view["run"],
                }
            )
    return {"runs": out}


def working(daemon: Daemon) -> bool:
    """Whether a part of a page is being made here now."""
    with _lock:
        return any(at == id(daemon.store) for at, _, _ in _live)


def shutdown(daemon: Daemon) -> None:
    """Ends every call of this daemon; the runs stay as they are and go on when a window asks for them."""
    with _lock:
        found = [x for (at, _, _), x in _live.items() if at == id(daemon.store)]
    for x in found:
        x.stop.set()
    for x in found:
        if x.thread is not None:
            x.thread.join(15)


def checked(daemon: Daemon, space_id: str, n: int, body: PageCheckedBody) -> PageView:
    """What the window found on version `n`: whether it opens (`first`), what it saw (`found`), what happened
    when it used it (`used`). Of a page a run makes the run decides what comes next. Any other comes into
    use if every check passed; what was not tried did not."""
    with daemon.store.tx():
        page = versions.version(daemon, space_id, n)
        new = [*body.get("first", []), *body.get("found", []), *body.get("used", [])]
        names = {f["check"] for f in new}
        found = [*(f for f in page["found"] if f["check"] not in names), *new]
        now = runs.get(daemon.store, space_id)
        ours = now is not None and n in now.body["ours"]
        if ours and now is not None:
            found = wish.kept_word(now.body, wish.pushed(now.body, found))
        versions.found(daemon, space_id, n, found)
        waited = now is not None and now.state == "running" and now.body["phase"] == "trying"
        if now is not None and waited and now.body["n"] == n:
            _tried(daemon, space_id, now, body, found)
    if ours:
        _go_on(daemon, space_id)
        _say(daemon, space_id)
        return store.view(daemon, space_id)
    used = versions.used(daemon, space_id)
    # looked at and used, and not behind the page in use, which the person may have chosen since
    looked = any(f["check"] not in {u["check"] for u in body.get("used", [])} for f in found)
    ready = bool(looked and body.get("used")) and (used is None or n > used["n"])
    if not ready or any(f["ok"] != "yes" for f in found):
        return store.view(daemon, space_id)
    return versions.use(daemon, space_id, n)


# --- what is decided when the window has answered ---------------------------------------------------------


def _faults(found: Iterable[PageFinding]) -> dict[str, int]:
    """The checks that failed, and how much each found: the window names the first eight and says how many
    more there are (`lumen/pages/frame/checks/look.ts`)."""
    out: dict[str, int] = {}
    for f in found:
        if f["ok"] == "no":
            named, _, more = f.get("line", "").partition(" | and ")
            rest = more.removesuffix(" more")
            count = named.count(" | ") + 1 + (int(rest) if rest.isdigit() else 0)
            # `walk` names one fault again on every way to it: who got further would look worse
            out[f["check"]] = 1 if f["check"] == "walk" else count
    return out


def better(new: list[PageFinding], old: list[PageFinding]) -> bool:
    """Whether a mend is worth taking: fewer checks fail, or as many with less in them. One that failed before
    and was not tried now counts as failing still."""
    was, now = _faults(old), _faults(new)
    for f in old:  # what nobody had tried before says nothing of the mend
        if f["ok"] == "not_tried":
            now.pop(f["check"], None)
    for f in new:
        if f["ok"] == "not_tried" and f["check"] in was:
            now[f["check"]] = was[f["check"]]
    return (len(now), sum(now.values())) < (len(was), sum(was.values()))


def _tried(
    daemon: Daemon, space_id: str, now: runs.Row, told: PageCheckedBody, found: list[PageFinding]
) -> None:
    body, n = now.body, now.body["n"]
    if "first" in told and n not in body["opened"]:
        first = told["first"]
        if any(f["ok"] == "no" for f in first):
            _took(now, "first")
            _judge(daemon, space_id, now, found)
        elif not first or any(f["ok"] != "yes" for f in first):
            body["tries"] += 1
            if body["tries"] >= TRIES:
                _fail(now, phrase("pages.run.untried"))
        else:
            _took(now, "first")
            body["opened"].append(n)
            body["since"] = clock.now_iso()
            if body["best"] is None and not body["anew"]:
                body["ready"] = n  # the first draft: it is shown now, and gone through behind it
    # of a page whose colours alone were changed the presses are known (`wish._presses`)
    seen = "found" in told and n == body.get("seen_only")
    if ("used" in told or seen) and n in body["opened"]:
        _took(now, "look" if seen else "use")
        _judge(daemon, space_id, now, found)
    runs.put(daemon.store, space_id, now)


def _judge(daemon: Daemon, space_id: str, now: runs.Row, found: list[PageFinding]) -> None:
    """The version that was tried stays, or gives way to the one it was made from; then it is mended, or that
    was it."""
    body, n, best = now.body, now.body["n"], now.body["best"]
    used = versions.used(daemon, space_id)
    if runs.theirs(body, used["n"] if used else 0):
        body["ready"] = None
        return _done(daemon, space_id, now)
    if best is None:
        body["best"] = n
    else:
        opens, opened = n in body["opened"], best in body["opened"]
        if opens > opened or (
            opens == opened and better(found, versions.version(daemon, space_id, best)["found"])
        ):
            body["best"] = n
            if opens and not body["anew"]:
                body["ready"] = n
            if not opened:
                versions.drop(daemon, space_id, best)
        else:
            versions.drop(daemon, space_id, n)
    left = wish.left(body, versions.version(daemon, space_id, body["best"])["found"])
    if left and body["mends"] < int(Params(daemon.settings).number("page_mends")):
        body.update(phase="mending", since=clock.now_iso())
    else:
        _done(daemon, space_id, now)


def _done(daemon: Daemon, space_id: str, now: runs.Row) -> None:
    body, best = now.body, now.body["best"]
    if best is not None and best not in body["opened"]:
        if wish.given_up(daemon, space_id, now):
            return
        versions.drop(daemon, space_id, best)
        body.update(phase="writing", n=None, best=None, mends=0)  # trying again writes it anew
        return _fail(now, phrase("pages.run.broken"))
    if body["anew"] and best is not None:
        used = versions.used(daemon, space_id)
        if used is None or not runs.theirs(body, used["n"]):
            body["ready"] = best
    if best is not None and "wish" in body:
        wish.corrected(daemon, space_id, body, versions.version(daemon, space_id, best)["found"])
    now.state, now.ended = "done", clock.now_iso()


def _fail(now: runs.Row, why: Phrase) -> None:
    now.state, now.ended = "failed", clock.now_iso()
    now.body["failed"] = why


def _took(now: runs.Row, step: str, seconds: float | None = None) -> None:
    """Keeps how long a step took. One the window was away in says nothing of the step."""
    long = runs.seconds(now.body["since"]) if seconds is None else seconds
    if not now.body["simulated"] and (seconds is not None or long < runs.WAITS_S):
        now.body["took"].setdefault(step, []).append(round(long, 1))


def wished(daemon: Daemon, space_id: str) -> None:
    """A wish took the place of what was still being mended: that ends, and the window hears of it."""
    for live in _mine(daemon, space_id):
        live.stop.set()
    _go_on(daemon, space_id)
    _say(daemon, space_id)


# --- the steps that run here ------------------------------------------------------------------------------


def _say(daemon: Daemon, space_id: str) -> None:
    state = store.view(daemon, space_id)["state"]
    daemon.events.publish({"type": "page_changed", "space_id": space_id, "page_state": state})


def _mine(daemon: Daemon, space_id: str) -> list[_Live]:
    with _lock:
        return [x for (at, space, _), x in _live.items() if (at, space) == (id(daemon.store), space_id)]


def _anew(
    daemon: Daemon, space_id: str, promise: PagePromise | None, before: int, *, anew: bool = False
) -> None:
    """A run from the beginning. A scene that was drawn once is kept, and so is the look that was chosen, or
    that the person took off."""
    with daemon.store.tx():
        old = runs.get(daemon.store, space_id)
        body = runs.fresh(before, promise or plain.promise(kinds.of(daemon, space_id)), anew=anew)
        if before and versions.drawings(daemon, space_id, before):
            body["scene"] = versions.drawings(daemon, space_id, before).get("scene", "")
        elif old is not None and old.body["scene"]:
            body["scene"] = old.body["scene"]
        body["theme"] = _look_of(daemon, space_id, before) if before else None
        if body["theme"] is None and old is not None:
            body["theme"] = old.body.get("theme") or None
        runs.put(daemon.store, space_id, runs.Row("running", body, clock.now_iso()))
    _go_on(daemon, space_id)


def _go_on(daemon: Daemon, space_id: str) -> None:
    """Starts what is due now and does not run yet."""
    if daemon.renewal.holds():
        return  # she is about to start again: the window asks each minute, and it goes on then
    now = runs.get(daemon.store, space_id)
    if now is None or now.state != "running":
        return
    if now.body["scene"] is None:
        _begin(daemon, space_id, now.body["id"], "scene")
    if _chooses(daemon, now.body):
        _begin(daemon, space_id, now.body["id"], "theme")
    if now.body["phase"] != "trying":
        _begin(daemon, space_id, now.body["id"], "page")


def _look_of(daemon: Daemon, space_id: str, n: int) -> dict[str, Any] | None:
    """The look version `n` wears: {} when it was taken off, None when none was ever chosen."""
    rows = daemon.store.query("SELECT theme FROM pages WHERE space_id = ? AND n = ?", (space_id, n))
    return json.loads(rows[0]["theme"]) if rows and rows[0]["theme"] is not None else None


def _chooses(daemon: Daemon, body: dict[str, Any]) -> bool:
    """Whether this project is still to get a look of its own. A run begun before there were any gets none."""
    return body.get("theme", {}) is None and Params(daemon.settings).on("page_own_look")


def _why(e: EngineError) -> PhraseValue:
    """Its words by their code where they have one, so the window says them and knows what stopped it."""
    return getattr(e, "code", None) or sentence(e.reason) or e.reason


def _begin(daemon: Daemon, space_id: str, run: str, part: Part) -> None:
    key, live = (id(daemon.store), space_id, part), _Live(threading.Event())
    with _lock:
        there = _live.get(key)
        if there is not None:
            there.again = True
            return
        _live[key] = live

    def once() -> None:
        try:
            step = _Step(daemon, space_id, live.stop)
            {"scene": step.scene, "theme": step.theme, "page": step.page}[part]()
        except (_Over, sqlite3.ProgrammingError):  # stopped, erased, or the daemon closed
            return
        except EngineError as e:
            log.info("the %s of a project was not made: %s", part, e.reason)
            _end(daemon, space_id, run, part, live.stop, phrase("pages.run.engine", reason=_why(e)))
        except Exception:  # said to the person; what was made so far stays
            log.exception("the making of a page failed")
            _end(daemon, space_id, run, part, live.stop, phrase("pages.run.failed"))

    def work() -> None:
        while True:
            once()
            with _lock:
                if not live.again:
                    del _live[key]
                    return
                live.again, live.stop = False, threading.Event()

    live.thread = RUNNER(work)


def _end(daemon: Daemon, space_id: str, run: str, part: Part, stopped: threading.Event, why: Phrase) -> None:
    """A step did not come to its end. Without a scene or a look of its own the page is whole; what was
    stopped is made when the run goes on."""
    if stopped.is_set():
        return
    try:
        with daemon.store.tx():
            now = runs.get(daemon.store, space_id)
            if now is None or now.body["id"] != run or now.state != "running":
                return
            if part == "scene":
                now.body["scene"] = ""
            elif part == "theme":
                now.body["theme"] = {}
            else:
                _fail(now, why)
            runs.put(daemon.store, space_id, now)
        _say(daemon, space_id)
    except sqlite3.ProgrammingError:
        return


class _Step:
    """The steps of one run that ask a model: each is written whole or not at all."""

    def __init__(self, daemon: Daemon, space_id: str, stop: threading.Event) -> None:
        self.daemon, self.space, self.stop = daemon, space_id, stop
        now = runs.get(daemon.store, space_id)
        self.run = now.body["id"] if now else ""
        self.budget, self.counted = Budget(space_id), 0.0
        self.day = past.day_of(clock.now_iso())

    def _now(self) -> runs.Row:
        """The run as it stands; `_Over` once it is not to go on. Asked again inside each write: the person
        may have stopped it, erased the project or closed it while a model thought."""
        now = runs.get(self.daemon.store, self.space)
        if now is None or now.body["id"] != self.run or now.state != "running" or self.stop.is_set():
            raise _Over
        if not admission.admitted(self.daemon, self.space):
            raise _Over
        return now

    def _call(self) -> Call:
        limit = float(Params(self.daemon.settings).number("page_call_s"))
        engine = engine_for(self.daemon, self.space)
        limits = CallLimits(timeout_s=limit, cancel=self.stop)
        return Call(self.daemon, self.space, engine, self.budget, limits)

    def _paid(self) -> None:
        """What was spent is kept whatever became of the step."""
        spent = (self.budget.cost_usd or 0.0) - self.counted
        if not spent:
            return
        self.counted += spent
        with self.daemon.store.tx():
            now = runs.get(self.daemon.store, self.space)
            if now is not None and now.body["id"] == self.run:
                now.body["cost_usd"] = (now.body["cost_usd"] or 0.0) + spent
                runs.put(self.daemon.store, self.space, now)

    def _talk(self) -> tuple[str, list[Any]]:
        fills = filled.get(self.daemon.store, self.space)
        said = (fills.body["talk"] if fills else "") or filled.talk(self.daemon.store, self.space)
        return said, fills.body["missing"] if fills else []

    # --- the page

    def page(self) -> None:
        while True:
            phase = self._now().body["phase"]
            if phase == "trying":
                return
            {"waiting": self._wait, "writing": self._write, "mending": self._mend}[phase]()
            _say(self.daemon, self.space)

    def _wait(self) -> None:
        until, begun = clock.awake_s() + FILL_WAIT_S, clock.awake_s()
        while fill.view(self.daemon, self.space)["state"] == "running" and clock.awake_s() < until:
            if self.stop.wait(0.3):
                raise _Over
        with self.daemon.store.tx():
            now = self._now()
            _took(now, "fill", clock.awake_s() - begun)
            now.body.update(phase="writing", since=clock.now_iso())
            runs.put(self.daemon.store, self.space, now)

    def _write(self) -> None:
        call, begun = self._call(), clock.awake_s()
        promise = cast(PagePromise, self._now().body["promise"])
        talk, missing = self._talk()
        own, records = kinds.of(self.daemon, self.space), kinds.records(self.daemon, self.space)
        try:
            drawn = writer.draw(call, writer.told(talk, own, promise, records, self.day, missing))
        finally:
            self._paid()
        lines = writer.lines(drawn.words, records, figures.figures(own, records, self.day))
        with self.daemon.store.tx():
            now = self._now()
            now.body["simulated"] = call.engine.simulated
            _took(now, "page", clock.awake_s() - begun)
            scene = now.body["scene"]
            theme = now.body.get("theme") or None
            self._try(now, drawn.html, lines, promise, {"scene": scene} if scene else {}, records, theme)

    def _try(
        self,
        now: runs.Row,
        html: str,
        lines: Any,
        promise: PagePromise,
        drawings: Any,
        records: Any,
        theme: Any,
    ) -> None:
        """Keeps a version for the window to try. `theme`: its look, None for that of the page in use."""
        made = versions.add(
            self.daemon,
            self.space,
            html,
            promise,
            by="athena",
            asked=now.body["wish"]["words"] if "wish" in now.body else "",
            look=writer.LOOK,
            theme=theme,
            drawings=drawings,
            lines=lines,
        )
        own = kinds.of(self.daemon, self.space)
        versions.found(self.daemon, self.space, made["n"], promised.check(html, own, promise, records))
        now.body["ours"].append(made["n"])
        now.body.update(phase="trying", n=made["n"], tries=0, since=clock.now_iso())
        runs.put(self.daemon.store, self.space, now)

    def _mend(self) -> None:
        call, begun, best = self._call(), clock.awake_s(), self._now().body["best"]
        page = versions.version(self.daemon, self.space, best)
        html, before = (
            versions.html(self.daemon, self.space, best),
            versions.lines(self.daemon, self.space, best),
        )
        talk, missing = self._talk()
        own, records = kinds.of(self.daemon, self.space), kinds.records(self.daemon, self.space)
        given = writer.told(talk, own, page["promise"], records, self.day, missing)
        faults = [f for f in page["found"] if f["ok"] == "no"]
        said = writer.without_outside([f.get("line", "") for f in faults], records, given + html)
        found = [{**f, "line": line} for f, line in zip(faults, said, strict=True)]
        try:
            new = writer.mend(call, given, html, writer.words_of(before), cast("list[PageFinding]", found))
        finally:
            self._paid()
        with self.daemon.store.tx():
            now = self._now()
            _took(now, "mend", clock.awake_s() - begun)
            now.body["mends"] += 1
            if new.bad or new.done:
                _done(self.daemon, self.space, now)
                runs.put(self.daemon.store, self.space, now)
                if new.bad:
                    log.info("a mend did not fit: %s", "; ".join(new.bad))
            else:
                worked = figures.figures(own, records, self.day)
                lines = writer.lines(new.words, records, worked, before)
                drawings = versions.drawings(self.daemon, self.space, best)
                # the look of the page that is mended: a wish may have left that of the one in use behind
                theme = _look_of(self.daemon, self.space, best)
                self._try(now, new.html, lines, page["promise"], drawings, records, theme)

    # --- the scene

    def scene(self) -> None:
        """The drawing of the project, laid into every page of this run that has none, also one that is
        shown."""
        if self._now().body["scene"] is not None:
            return
        try:
            code = writer.scene(self._call(), self._talk()[0])
        finally:
            self._paid()
        with self.daemon.store.tx():
            now = self._now()
            now.body["scene"] = code
            for n in now.body["ours"] if code else []:
                versions.draw(self.daemon, self.space, n, {"scene": code})
            runs.put(self.daemon.store, self.space, now)
        _say(self.daemon, self.space)

    # --- its own look

    def theme(self) -> None:
        """The look of the project, laid into every page of this run that has none, also one that is shown."""
        if not _chooses(self.daemon, self._now().body):
            return
        try:
            chosen = writer.theme(self._call(), self._talk()[0])
        finally:
            self._paid()
        with self.daemon.store.tx():
            now = self._now()
            now.body["theme"] = chosen or {}
            if chosen:
                for n in now.body["ours"]:
                    versions.dress(self.daemon, self.space, n, chosen)
            runs.put(self.daemon.store, self.space, now)
        _say(self.daemon, self.space)

"""What really works between this computer and a connected one, line by line (ADR 0201).

Every line tries the thing itself, over the routes the feature uses, and none is taken from what was seen
before, except that the other computer reached this one lately.

- ``message`` costs one small turn there. It is asked as an app asks (:data:`ASKER`), never as the person: the
  question and its answer stay in that computer's conversation under that name, and in no memory.
- ``memory`` keeps one marked line here, reads it back from the other computer once that one has fetched it,
  forgets it here and waits until it has gone there too. The other computer is asked to look at once
  (``POST /peer/brain/look``), so this takes seconds; one that cannot be asked looks once in
  :data:`~athena.peer.replicate.PULL_EVERY_S`. Whatever ends the check, the line is forgotten here, and the
  other computer forgets it at its next look. One left by an Athena that was ended in the middle goes at the
  next check (:func:`clear`). Like all that is forgotten it lies in the trash of both for a day.
- ``work`` asks what the other computer would work on. Nothing is started.

A grant that was not given is ``not_ready``, never ``failed``. ``works`` carries a reason where there is
something to add: two builds that differ and understand each other. A reason is a phrase of
:mod:`athena.codes.devices`, its code beside its English.
"""

from __future__ import annotations

import json
import threading
import time
import weakref
from collections.abc import Callable, Iterator, Mapping
from contextlib import contextmanager, suppress
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any, Literal, NotRequired, TypedDict, get_args

from athena.clock import mint
from athena.codes import REGISTRY, Said, said, slots
from athena.contracts import Phrase
from athena.errors import ApiError
from athena.peer import remote
from athena.peer.client import CallResult, call
from athena.peer.listener import log, peer_error
from athena.peer.plain import shown
from athena.peer.presence import PRESENCE_EVERY_S, build_here
from athena.peer.registry import TOUCH_EVERY_S, WIRE
from athena.peer.replicate import PULL_EVERY_S

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.peer.listener import PeerHost, Reply
    from athena.peer.registry import PeerRow

__all__ = ["CheckLine", "CheckState", "CheckWhat", "Told", "ask_there", "clear", "run"]

CheckWhat = Literal["hello_out", "hello_back", "build", "memory", "message", "apps", "work"]
CheckState = Literal["works", "failed", "not_ready"]

#: The other computer says hello this often, and a visit is written down at most this often: one that came
#: within both, twice over, came lately.
LATELY_S = 2 * (PRESENCE_EVERY_S + TOUCH_EVERY_S)
#: How long its next hello is waited for when it did not.
HEARD_WAIT_S = PRESENCE_EVERY_S + 10.0
#: How long the marked line may take to get there, and to go from there: one look of that one, and room.
MEMORY_WAIT_S = PULL_EVERY_S + 30.0
#: How often something waited for is looked at.
LOOK_EVERY_S = 0.5
#: How long the other Athena may take to answer the check's question.
ANSWER_WAIT_S = 180.0

QUESTION = "This only checks that you can be reached. Answer with the one word: yes."
#: Who asks it, there: Athena here, by herself, and not the person.
ASKER = "The connection check"
#: How the marked line begins. Only the check writes one like it.
MARK = "Athena's connection check, forgotten again in a moment"
#: Shaped like a memory's id, and nobody's.
_NO_MEMORY = "mem_000000000000"


class CheckLine(TypedDict):
    what: CheckWhat
    state: CheckState
    #: One plain sentence, with failed and not_ready, and with works where there is something to add.
    reason: NotRequired[str]
    reason_code: NotRequired[Phrase]  # always with a reason


@dataclass(frozen=True)
class Found:
    state: CheckState
    why: Said | None = None


WORKS = Found("works")

#: One check at a time for each host: two would forget each other's line.
_RUNNING: weakref.WeakKeyDictionary[PeerHost, threading.Lock] = weakref.WeakKeyDictionary()
_GUARD = threading.Lock()


def run(host: PeerHost, daemon: Daemon, peer_id: str) -> Reply:
    """``POST /devices/{peer_id}/check``: ``200 {ok, lines}``, every line once and in order;
    404 ``unknown_ref``; 409 ``busy`` while another check runs here."""
    row = host.registry.get(peer_id)
    if row is None or row.kind != "pc":
        return peer_error(404, "unknown_ref", "No such computer is connected.")
    with _GUARD:
        lock = _RUNNING.setdefault(host, threading.Lock())
    if not lock.acquire(blocking=False):
        return peer_error(409, "busy", "A check is running already. Wait for it to end.")
    try:
        clear(daemon)
        return 200, {"ok": True, "lines": _Check(host, daemon, row).lines()}
    finally:
        lock.release()


def clear(daemon: Daemon) -> int:
    """Forgets every marked line this computer wrote, and answers how many there were: a check cut off with
    its Athena could not. The other computer's own are left to it."""
    left = daemon.store.query(
        "SELECT id FROM memory WHERE space_id = '' AND kind = 'episode' AND device IS NULL"
        " AND turn_id IS NULL AND substr(text, 1, ?) = ?",
        (len(MARK), MARK),
    )
    for row in left:
        _forget(daemon, row["id"])
    return len(left)


def _forget(daemon: Daemon, mem_id: str) -> None:
    with suppress(ApiError):  # the person was faster
        daemon.memory.forget(mem_id)


class _Check:
    def __init__(self, host: PeerHost, daemon: Daemon, row: PeerRow) -> None:
        self.host, self.daemon, self.row = host, daemon, row
        self.name = shown(row.name)
        self.hello: Mapping[str, Any] | None = None

    def lines(self) -> list[CheckLine]:
        found = {"hello_out": self._tried("hello_out", self.hello_out)}
        if self.hello is None:
            lately = WORKS if self._lately() else self._failed("not_lately")
            rest = self._not_ready("not_tried")
            found |= {what: rest for what in get_args(CheckWhat) if what != "hello_out"}
            found["hello_back"] = lately
        else:
            # the memory last: nothing she is asked there shall find the marked line in it
            for what, look in (
                ("build", self.build),
                ("hello_back", self.hello_back),
                ("message", self.message),
                ("apps", self.apps),
                ("work", self.work),
                ("memory", self.memory),
            ):
                found[what] = self._tried(what, look)
        out: list[CheckLine] = []
        for what in get_args(CheckWhat):
            line: CheckLine = {"what": what, "state": found[what].state}
            if (why := found[what].why) is not None:
                line["reason"], line["reason_code"] = why.text, why.code
            out.append(line)
        return out

    def _failed(self, code: str) -> Found:
        return Found("failed", self._why(code))

    def _not_ready(self, code: str) -> Found:
        return Found("not_ready", self._why(code))

    def _why(self, code: str, **more: Any) -> Said:
        code = f"devices.check.{code}"
        named = {"device": self.name} if "device" in slots(REGISTRY[code]) else {}
        return said(code, **named, **more)

    def _tried(self, what: str, look: Callable[[], Found]) -> Found:
        try:
            return look()
        except Exception as exc:  # one line's bug never costs the others
            log(f"the check's {what} raised {type(exc).__name__}")
            return self._failed("broke")

    # --- the parts ------------------------------------------------------------------------------------

    def _get(self, path: str) -> CallResult:
        url, token = self.host.keys.url(self.row.peer_id), self.host.keys.token(self.row.peer_id)
        return call(url, "GET", path, token=token) if url and token else CallResult(0, {}, "no key")

    def _look_here(self) -> None:
        """Asks the other computer to look at this one's memory now; one that cannot looks by itself."""
        url, token = self.host.keys.url(self.row.peer_id), self.host.keys.token(self.row.peer_id)
        if url and token:
            call(url, "POST", "/peer/brain/look", {}, token=token)

    def _until[T](self, look: Callable[[], T | None], within: float) -> T | None:
        """What `look` finds, asked again until it finds something, the time is up or Athena closes."""
        ends = time.monotonic() + within
        while (found := look()) is None:
            if time.monotonic() >= ends or self.host._stop.is_set():
                return None
            self.host.wait(LOOK_EVERY_S)
        return found

    def _no(self, answer: CallResult, not_given: str) -> Found:
        """Why the other computer did not do it: the code `not_given` when it never allowed it."""
        if not answer.reached:
            return self._failed("no_answer")
        if answer.body.get("error") == "grant_missing":
            return self._not_ready(not_given)
        if answer.status == 404:
            return self._not_ready("too_old")
        return self._failed("unclear")

    # --- the lines ------------------------------------------------------------------------------------

    def hello_out(self) -> Found:
        url, token = self.host.keys.url(self.row.peer_id), self.host.keys.token(self.row.peer_id)
        if not url or not token:
            return self._failed("not_finished")
        status, body = self.host.presence.hello(url, token)
        if status == 401:
            return self._failed("removed_there")
        if status != 200 or body is None:
            return self._failed("no_answer")
        if body.get("device_id") != self.row.peer_id:
            return self._failed("another_there")
        self.hello = body
        return WORKS

    def _lately(self) -> bool:
        row = self.host.registry.get(self.row.peer_id)
        try:
            seen = datetime.fromisoformat(row.last_seen or "") if row is not None else None
        except ValueError:
            return False
        if seen is None:
            return False
        seen = seen if seen.tzinfo else seen.replace(tzinfo=UTC)
        return (self.host.now() - seen).total_seconds() <= LATELY_S

    def hello_back(self) -> Found:
        if self._until(lambda: self._lately() or None, HEARD_WAIT_S):
            return WORKS
        return self._failed("not_reached_from")

    def build(self) -> Found:
        assert self.hello is not None
        wire, theirs = self.hello.get("wire"), self.hello.get("build")
        known = wire if isinstance(wire, int) and not isinstance(wire, bool) else 0
        if known != WIRE:
            return self._failed("older_there" if known < WIRE else "older_here")
        if theirs != build_here():
            return Found("works", self._why("versions_differ"))
        return WORKS

    def message(self) -> Found:
        assert self.hello is not None
        if "wire" not in self.hello:  # it would keep the question as the person's own words
            return self._not_ready("too_old")
        told = ask_there(self.host, self.row.peer_id, QUESTION, ANSWER_WAIT_S, app=ASKER)
        if told.error == "grant_missing":
            return self._not_ready("no_messages")
        if told.simulated or told.error == "engine_unavailable":
            return self._not_ready("no_model")
        if told.error == "busy":
            return self._not_ready("busy")
        if told.error or not told.text:
            return self._failed("answer_late" if told.error == "no_answer" else "no_words")
        return WORKS

    def apps(self) -> Found:
        answer = self._get("/peer/apps")
        if answer.status != 200:
            return self._no(answer, "apps_not_allowed")
        return WORKS if answer.body.get("offered") else self._not_ready("no_app")

    def work(self) -> Found:
        from athena.swarm.away import _said_there

        if self.daemon.settings.local_only():
            return self._not_ready("work_kept_here")
        answer = self._get("/peer/work")
        if answer.status != 200:
            return self._no(answer, "work_not_allowed")
        raw = answer.body.get("offers")
        offers = [o for o in (raw if isinstance(raw, list) else []) if isinstance(o, dict)]
        if not offers:
            return self._not_ready("work_not_agreed")
        here = self._repositories({str(o.get("repo")) for o in offers})
        shared = [o for o in offers if o.get("repo") in here]
        if not shared:
            return self._not_ready("work_not_here")
        if not any(isinstance(o.get("free"), int) and o["free"] > 0 for o in shared):
            why = _said_there(self.name, answer.body).code
            return Found("not_ready", self._why("work_not_now", why=why))
        return Found("works", self._why("work_ready"))

    def _repositories(self, wanted: set[str]) -> set[str]:
        """Which of these repositories, by their first commit, a project here works in."""
        from athena.swarm.bundle import Parcels

        if self.daemon.data_dir is None:
            return set()
        git = Parcels(self.daemon.data_dir.resolve() / "no-hooks")
        found: set[str] = set()
        for space in self.daemon.spaces.list():
            if found == wanted:
                break
            with suppress(ApiError):  # a project without a folder of code
                first = git.first_commit(self.daemon.runs.folder(space["id"])[1])
                found |= {first} & wanted if first is not None else set()
        return found

    def memory(self) -> Found:
        if "memory" not in self.row.grants:
            return self._not_ready("memory_not_shared")
        path = "/peer/brain/file?id="
        first = self._get(path + _NO_MEMORY)
        if first.body.get("error") != "not_found":
            return self._no(first, "memory_not_shared_there")
        text = f"{MARK} ({mint('chk_')})"

        def there() -> bool | None:
            """Whether the other computer holds the line; None when it did not say."""
            answer = self._get(path + mem_id)
            if answer.status == 200:
                return answer.body.get("text") == text
            return False if answer.status == 404 else None

        mem_id = _NO_MEMORY
        try:
            mem_id = self.daemon.memory.append_episode("", text)["id"]
            self._look_here()
            came = self._until(lambda: there() or None, MEMORY_WAIT_S)
        finally:
            clear(self.daemon)
        self._look_here()
        gone = self._until(lambda: True if there() is False else None, MEMORY_WAIT_S)
        if not came:
            return self._failed("memory_not_fetched")
        if not gone:
            return self._failed("memory_not_gone")
        return WORKS


# --- one question to the other Athena -------------------------------------------------------------------


@dataclass
class Told:
    """What the other Athena answered. ``error`` is empty when she finished."""

    text: str = ""
    error: str = ""
    reason: str = ""
    simulated: bool = False
    cards: list[str] = field(default_factory=list)  # what waits for a signature there


def ask_there(
    host: PeerHost,
    peer_id: str,
    text: str,
    within: float,
    given_up: Callable[[], bool] = lambda: False,
    *,
    app: str,
) -> Told:
    """One message to a connected computer's Athena that ``app`` sends, not the person, and her whole answer,
    waited for ``within`` seconds. Only for one whose hello names its ``wire``: an older build keeps the words
    as the person's.
    Giving up ends the waiting, not her turn there."""
    ends = time.monotonic() + within
    status, sent = remote.send_message(host, {"text": text}, peer_id, app=app)
    if status != 200:
        return Told(error=str(sent.get("error") or "unknown"), reason=_sentence(sent.get("reason")))
    told, seen = Told(), 0
    while not given_up() and time.monotonic() < ends:
        frames = remote.relay_turn(host, {"from": str(seen)}, peer_id, sent["request_id"])
        if isinstance(frames, tuple):
            error, reason = frames[1].get("error"), frames[1].get("reason")
            return Told(error=str(error or "unknown"), reason=_sentence(reason))
        with _closing(frames):
            for frame in frames:
                event = _event(frame)
                if event is None:
                    continue
                if _heard(told, event):
                    return told
                seen += 1
                if given_up() or time.monotonic() >= ends:
                    break
        if host._stop.is_set():
            break
        host.wait(min(LOOK_EVERY_S, 0.2))  # a stream that ended at once is not asked for in a tight loop
    return Told(error="no_answer", reason="She has not answered in time. Her answer stays there.")


def _heard(told: Told, event: dict[str, Any]) -> bool:
    """Takes one event of the turn; True when it was the last."""
    kind = event.get("kind")
    if kind == remote.CLOSED_KIND:
        return True
    if kind == "turn.started":
        told.simulated = event.get("simulated") is True
    elif kind == "turn.finished":
        told.text = str(event.get("text") or "").strip()
    elif kind == "decision.requested":
        told.cards.append(str(event.get("id") or ""))
    elif kind == "turn.error":
        told.error = str(event.get("reason") or "unknown")
        told.reason = _sentence(event.get("detail"))
    return False


def _event(frame: str) -> dict[str, Any] | None:
    for line in frame.splitlines():
        if line.startswith("data: "):
            with suppress(ValueError):
                event = json.loads(line[6:])
                return event if isinstance(event, dict) else None
    return None


@contextmanager
def _closing(frames: Iterator[str]) -> Iterator[None]:
    try:
        yield
    finally:
        close = getattr(frames, "close", None)
        if callable(close):
            close()


def _sentence(words: object) -> str:
    """Another computer's reason as one sentence that ends."""
    said = shown(words)[:300].rstrip(".") if words else "It did not say why"
    return f"{said[:1].upper()}{said[1:]}."

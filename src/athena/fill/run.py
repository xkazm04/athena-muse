"""Filling a page: what the person said, a few drafts, and after the signature what their files say, each
marked as what it is (docs/features/filling.md). All of one filling is one line of what was done, so one Undo
takes it back, and what the person has touched since stays."""

from __future__ import annotations

import logging
import sqlite3
import threading
from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from athena import admission, clock
from athena import engine as engine_mod
from athena.buildup.trade import Missing
from athena.calls import Call
from athena.codes import phrase
from athena.contracts import Fill, FillSureBody, OwnSet, PageKeptFrom, PageRow, Phrase
from athena.engine import EngineError
from athena.engine.cli import CallLimits
from athena.errors import ApiError
from athena.fill import sources, state, witness
from athena.fill import view as shown
from athena.fill.putting import open_line, places_of, put_right, to_read, write
from athena.fill.rows import Filled as Filled
from athena.fill.rows import ref_of
from athena.fill.rows import rows as rows
from athena.keys import KeyStore
from athena.own import kinds, past, sets
from athena.spend import Budget
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: So long a file that is still being read is waited for.
FILE_WAIT_S = 120.0


# --- putting it in --------------------------------------------------------------------------------------


def put(
    daemon: Daemon,
    space_id: str,
    filled: Filled,
    talk: str,
    *,
    missing: list[Missing] | None = None,
    kept_from: list[PageKeptFrom] | None = None,
    cost_usd: float | None = None,
    simulated: bool = False,
) -> int:
    """Puts in what `rows` found, as one line of what was done, and answers its number. Before the signature
    it may be put anew: the line before is taken back, and what the person has touched since stays. What
    others rely on is kept beside it until it was witnessed.
    `kept_from`: of the promise that is signed with it."""
    with daemon.records.batch(), daemon.store.tx():
        old = state.get(daemon.store, space_id)
        if old is not None and old.change is not None and not old.undone:
            kinds.back(daemon, space_id, old.change)
            state.take_back(daemon.store, space_id, old.change)
        body = state.fresh(talk, missing or [], kept_from)
        if old is not None:
            body["run"] = old.body["run"]
        body.update(
            put=True, held=filled.held, places=places_of(filled.places, filled.held), simulated=simulated
        )
        now = state.Row(old.state if old else "done", body, open_line(daemon, space_id), clock.now_iso())
        _add(now, cost_usd)
        write(daemon, space_id, now, filled.told, "person", filled.places)
        write(daemon, space_id, now, filled.drafted, "model", {}, filled.usual)
        state.put(daemon.store, space_id, now)
    _say(daemon, space_id, now.state)
    assert now.change is not None
    return now.change


# --- the run --------------------------------------------------------------------------------------------

#: Starts the work; a test puts one that works at once.
RUNNER: Callable[[Callable[[], None]], threading.Thread | None]


def _thread(work: Callable[[], None]) -> threading.Thread:
    out = threading.Thread(target=work, name="athena-fill", daemon=True)
    out.start()
    return out


RUNNER = _thread


@dataclass
class _Live:
    stop: threading.Event
    thread: threading.Thread | None = None


#: What runs now, by project. A fill that says "running" and is not here ended with the app.
_live: dict[tuple[int, str], _Live] = {}
_lock = threading.Lock()


class _Over(Exception):
    """The project, the fill or its line is gone, or belongs to another run: nothing more is written."""


def engine_for(daemon: Daemon, space_id: str) -> engine_mod.Engine:
    """The engine these calls run on (a seam for tests)."""
    return engine_mod.for_daemon(daemon, KeyStore(daemon.data_dir), space_id=space_id)


def _runs(daemon: Daemon, space_id: str) -> bool:
    with _lock:
        return (id(daemon.store), space_id) in _live


def start(daemon: Daemon, space_id: str) -> Fill:
    """Begins, or goes on where it stopped, and answers at once; what comes of it is told by `fill_changed`.
    One that is done reads the files that came since. Nothing is said twice, and what the person has touched
    stays. After it was taken back it begins anew, as a new line."""
    if not _runs(daemon, space_id) and sets.has(daemon.store, space_id):
        with daemon.store.tx():
            old = state.get(daemon.store, space_id)
            if old is None or old.undone:
                was = old.body if old else {}
                body = state.fresh(was.get("talk", ""), was.get("missing", []), was.get("kept_from"))
                old = state.Row("running", body, None, clock.now_iso())
            old.state, old.ended = "running", None
            old.body.update(run=clock.mint("run_"), failed=None)
            state.put(daemon.store, space_id, old)
            run = str(old.body["run"])
        _say(daemon, space_id, "running")
        _begin(daemon, space_id, run)
    return view(daemon, space_id)


def sign(daemon: Daemon, space_id: str) -> None:
    """What stands becomes valid with the signature, and what the project was given to read is read; called by
    the build-up when it is signed, inside its transaction. The work waits for that one to end."""
    start(daemon, space_id)


def view(daemon: Daemon, space_id: str) -> Fill:
    """Where filling the page stands."""
    return shown.view(daemon, space_id, runs=_runs(daemon, space_id))


def stop(daemon: Daemon, space_id: str) -> Fill:
    """Ends it; what is in stays, and `start` goes on from there."""
    with _lock:
        found = _live.get((id(daemon.store), space_id))
    if found is not None:
        found.stop.set()
        with daemon.store.tx():
            now = state.get(daemon.store, space_id)
            if now is not None and now.state == "running":
                now.state, now.ended = "stopped", clock.now_iso()
                state.put(daemon.store, space_id, now)
        _say(daemon, space_id, "stopped")
    return view(daemon, space_id)


def settle(daemon: Daemon, space_id: str, body: FillSureBody) -> Fill:
    """The person's word on what only they can say: it stands as told by them, on a line of their own, or
    goes for good."""
    with daemon.records.batch(), daemon.store.tx():
        now = state.get(daemon.store, space_id)
        asked = (body["record"], body["field"], body["origin"])
        here = [s for s in now.body["sure"] if (s["record"], s["field"], s["origin"]) == asked] if now else []
        if now is None or not here or now.undone:
            raise ApiError("unknown_ref", "that is not asked any more")
        one = here[-1]
        if body["take"]:
            kind, _, key = one["record"].partition(":")
            row: PageRow = {"kind": kind, "key": key, "fields": {one["field"]: one["says"]}}
            places = (
                {one["record"]: {one["field"]: one["at"]}}
                if one["origin"] == "person" and "at" in one
                else {}
            )
            line = open_line(daemon, space_id, by="person", words="You said that it is so")
            kinds.put_own(daemon, space_id, [row], by="person", origin="person", change=line, places=places)
        now.body["sure"] = [s for s in now.body["sure"] if s not in here]
        state.put(daemon.store, space_id, now)
    _say(daemon, space_id, now.state)
    return view(daemon, space_id)


def working(daemon: Daemon) -> bool:
    """Whether a page is being filled here now."""
    with _lock:
        return any(store == id(daemon.store) for store, _ in _live)


def shutdown(daemon: Daemon) -> None:
    """Ends every run of this daemon: no call outlives it."""
    with _lock:
        found = [x for (store, _), x in _live.items() if store == id(daemon.store)]
    for x in found:
        x.stop.set()
    for x in found:
        if x.thread is not None:
            x.thread.join(15)


def _begin(daemon: Daemon, space_id: str, run: str) -> None:
    key, live = (id(daemon.store), space_id), _Live(threading.Event())
    with _lock:
        if key in _live:
            return
        _live[key] = live

    def work() -> None:
        ended: Phrase | None = None
        try:
            _Run(daemon, space_id, run, live.stop).work()
        except _Over:
            return
        except EngineError as e:
            log.info("the filling of a page stopped: %s", e.reason)
            ended = None if live.stop.is_set() else phrase("fill.stopped.engine", reason=e.reason)
        except sqlite3.ProgrammingError:  # the daemon closed
            return
        except Exception:  # said on the page; what is in stays
            log.exception("the filling of a page failed")
            ended = phrase("fill.stopped.failed")
        finally:
            with _lock:
                _live.pop(key, None)
        _end(daemon, space_id, run, live.stop.is_set() or ended is not None, ended)

    live.thread = RUNNER(work)


def _end(daemon: Daemon, space_id: str, run: str, stopped: bool, why: Phrase | None) -> None:
    try:
        with daemon.store.tx():
            now = state.get(daemon.store, space_id)
            if now is None or now.body["run"] != run or now.state != "running":
                return
            now.state, now.ended = "stopped" if stopped else "done", clock.now_iso()
            now.body["failed"] = why
            state.put(daemon.store, space_id, now)
    except sqlite3.ProgrammingError:
        return
    _say(daemon, space_id, now.state)


def _say(daemon: Daemon, space_id: str, how: Any) -> None:
    daemon.events.publish({"type": "fill_changed", "space_id": space_id, "fill_state": how})


def _add(now: state.Row, cost: float | None) -> None:
    if cost:
        now.body["cost_usd"] = (now.body.get("cost_usd") or 0.0) + cost


class _Run:
    """One run over what is still to be done: each step is written whole or not at all, so the next run begins
    after the last that is in."""

    def __init__(self, daemon: Daemon, space_id: str, run: str, stop: threading.Event) -> None:
        self.daemon, self.space, self.run, self.stop = daemon, space_id, run, stop
        self.budget, self.counted = Budget(space_id), 0.0
        self.day = past.day_of(clock.now_iso())

    def work(self) -> None:
        body = self._now().body
        self.call = self._call()
        if not body["put"]:
            self._rows(body)
        if not self._now().body["read"]:
            self._read()
        self._files()

    def _call(self) -> Call:
        limit = float(Params(self.daemon.settings).number("page_call_s"))
        limits = CallLimits(timeout_s=limit, cancel=self.stop)
        engine = engine_for(self.daemon, self.space)
        return Call(self.daemon, self.space, engine, self.budget, limits)

    def _now(self) -> state.Row:
        """The fill as it stands; `_Over` once it is not this run's any more. Asked again inside each write:
        the person may have erased the project, closed it or taken the fill back while a model thought."""
        now = state.get(self.daemon.store, self.space)
        if now is None or now.body["run"] != self.run or now.state != "running" or now.undone:
            raise _Over
        if not admission.admitted(self.daemon, self.space):
            raise _Over
        return now

    def _keep(self, now: state.Row) -> None:
        spent = self.budget.cost_usd or 0.0
        _add(now, spent - self.counted)
        self.counted = spent
        state.put(self.daemon.store, self.space, now)

    def _rows(self, body: dict[str, Any]) -> None:
        """The first records, where nobody has put them in yet."""
        talk = body["talk"] or state.talk(self.daemon.store, self.space)
        own = kinds.of(self.daemon, self.space)
        filled = Filled([], [])
        if talk and not any(r["kind"] != "value" for r in kinds.records(self.daemon, self.space)):
            filled = rows(self.call, talk, own, self.day, body["missing"])
        with self.daemon.records.batch(), self.daemon.store.tx():
            now = self._now()
            if now.change is None and (filled.told or filled.drafted):
                now.change = open_line(self.daemon, self.space)
            write(self.daemon, self.space, now, filled.told, "person", filled.places)
            write(self.daemon, self.space, now, filled.drafted, "model", {}, filled.usual)
            now.body.update(
                put=True,
                talk=talk,
                held=filled.held,
                places=places_of(filled.places, filled.held),
                simulated=self.call.engine.simulated,
            )
            self._keep(now)
        _say(self.daemon, self.space, "running")

    # --- the second reader

    def _read(self) -> None:
        """What stands as said is held against the talk. While nobody has read it a second time, nothing that
        others rely on stands there: it is asked."""
        body = self._now().body
        own = kinds.of(self.daemon, self.space)
        seen = to_read(self.daemon, self.space, body["held"])
        claims: list[witness.Claim] | None = None
        if Params(self.daemon.settings).on("fill_read") and body["talk"]:
            claims = witness.read(self.call, body["talk"], own, seen, self.day)
        with self.daemon.records.batch(), self.daemon.store.tx():
            now = self._now()
            self._settle(own, now, claims)
            now.body.update(read=True, held=[], places={})
            self._keep(now)
        _say(self.daemon, self.space, "running")

    def _settle(self, own: OwnSet, now: state.Row, claims: list[witness.Claim] | None) -> None:
        by = {(c.record, c.field): c for c in claims or []}
        stands: list[PageRow] = []
        for row in now.body["held"]:
            fields = {}
            for f, v in row["fields"].items():
                if claims is not None and (ref_of(row), f) not in by:
                    fields[f] = v
                    continue
                one: state.Waits = {
                    "record": ref_of(row),
                    "field": f,
                    "says": v,
                    "origin": "person",
                    "why": "relied",
                }
                if at := now.body["places"].get(ref_of(row), {}).get(f):
                    one["at"] = at
                now.body["sure"].append(one)
            if fields:
                stands.append({"kind": row["kind"], "key": row["key"], "fields": fields})
        if now.change is None and (stands or by):
            now.change = open_line(self.daemon, self.space)
        put_right(self.daemon, self.space, own, now, list(by.values()))
        write(self.daemon, self.space, now, stands, "person", now.body["places"])

    # --- what their files say

    def _files(self) -> None:
        from athena.intake import reading

        for item in self.daemon.files.list(self.space):
            if "reading" not in item or self._now().body["files"].get(item["id"]) == state.WHOLE:
                continue
            until = clock.awake_s() + FILE_WAIT_S
            while item.get("reading") == "waiting" and clock.awake_s() < until:
                if self.stop.wait(0.2):
                    raise _Stopped("stopped")
                try:
                    item = self.daemon.files.get(self.space, item["id"])
                except ApiError:  # left out meanwhile
                    break
            if item.get("reading") not in ("read", "partly"):
                continue
            begin = int(self._now().body["files"].get(item["id"], 0))
            for _ in range(sources.STRETCHES):
                try:
                    told_ = reading.told(self.daemon, self.space, item["id"], start=begin)
                except ApiError:
                    break
                if told_.until > begin and not self.call.engine.simulated:
                    self._stretch(item["id"], told_.words, begin, told_.until, told_.total)
                begin = told_.until
                if begin >= told_.total:
                    break
            with self.daemon.store.tx():
                now = self._now()
                now.body["files"][item["id"]] = state.WHOLE
                if begin < told_.total:
                    now.body["cut"] = [*now.body["cut"], item["id"]]
                self._keep(now)

    def _stretch(self, file_id: str, words: str, begin: int, until: int, total: int) -> None:
        own, there = kinds.of(self.daemon, self.space), kinds.records(self.daemon, self.space)
        raw = sources.ask(self.call, own, there, words, self.day)
        with self.daemon.records.batch(), self.daemon.store.tx():
            now = self._now()
            try:
                item = self.daemon.files.get(self.space, file_id)
                parts = sources.lines(self.daemon, self.space, file_id, begin, until)
            except ApiError:  # left out while she read it: none of it goes in
                return
            there = kinds.records(self.daemon, self.space)
            taken = set(kinds.ever(self.daemon, self.space))
            found = sources.read(raw, own, there, item, parts, taken)
            if now.change is None and found.rows:
                now.change = open_line(self.daemon, self.space)
            write(self.daemon, self.space, now, found.rows, f"file:{file_id}", found.places)
            now.body["sure"] += found.sure
            now.body["files"][file_id] = until
            self._keep(now)
        _say(self.daemon, self.space, "running")


class _Stopped(EngineError):
    """Stop was pressed while nothing was asked."""

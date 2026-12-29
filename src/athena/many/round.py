"""What comes after the list (ADR 0189): one signature makes each ticked folder a project she looks after, and
she reads them one after another, the liveliest first, each in one call. It stops when the person says so,
waits when the plan has no more room, and goes on where it was, after a restart too. All of it is taken back
in one press on the day it was signed."""

from __future__ import annotations

import json
import logging
import sqlite3
import threading
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

from athena import clock, language
from athena import engine as engine_mod
from athena.calls import call_measured, smaller
from athena.codes import phrase, said
from athena.contracts import (
    NAME_MAX,
    EngineId,
    Many,
    ManyLimit,
    ManyPaper,
    ManyRound,
    Phrase,
)
from athena.engine import EngineError
from athena.engine.cli import CallLimits, call_limits
from athena.engine.manifest import manifest
from athena.erase import erase
from athena.errors import ApiError
from athena.events import RESYNC
from athena.keys import KeyStore
from athena.many import ask, days, inventory, stand
from athena.openwork import facts

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.many.checklist import Checklist

log = logging.getLogger(__name__)

#: One reading may last so long, and the plan is asked again so often while it has no room.
CALL_S = 120.0
HELD_EVERY_S = 60.0
#: So many calls in a row that her engine refused end the round: the next would be refused too.
FAILS_MAX = 2
#: What one reading takes on average (est.), for the paper.
TOKENS_EACH = 4000

Body = dict[str, Any]


def _bad(code: str, status: int | None = None) -> ApiError:
    return ApiError("bad_request", said(f"many.{code}"), status)


def engine_for(daemon: Daemon, space_id: str) -> engine_mod.Engine:
    """The engine a project is read on: its own or the one of Settings, on its smaller model, since each is
    asked for two sentences (a seam for tests)."""
    return smaller(engine_mod.for_daemon(daemon, KeyStore(daemon.data_dir), space_id=space_id))


#: Starts the work; a test puts one that works at once.
def _thread(work: Callable[[], None]) -> threading.Thread:
    out = threading.Thread(target=work, name="athena-many-read", daemon=True)
    out.start()
    return out


RUNNER: Callable[[Callable[[], None]], threading.Thread | None] = _thread


class _Over(Exception):
    """The person stopped it, or she is closed."""


def _goes(engine_id: EngineId, model: str) -> str:
    """To whom the words go that this engine reads; "" when they stay on this computer."""
    if engine_mod.leaves_device(engine_id) or (engine_id == "local" and engine_mod.runs_elsewhere(model)):
        return manifest(engine_id).provider
    return ""


def _today(at: str | None = None) -> str:
    """The day by this computer's clock."""
    when = clock.parse_iso(at) if at else clock.now()
    return cast("datetime", when).astimezone().date().isoformat()


class Round:
    def __init__(self, daemon: Daemon, held: Checklist) -> None:
        self._daemon, self._list = daemon, held
        self._lock = threading.RLock()
        self._stop: threading.Event | None = None  # of the thread that works now
        self._thread: threading.Thread | None = None

    # --- its row --------------------------------------------------------------------------------------------

    def _body(self) -> Body | None:
        rows = self._daemon.store.query("SELECT body FROM many_round WHERE id = 1")
        return json.loads(rows[0]["body"]) if rows else None

    def _put(self, body: Body | None) -> None:
        if body is None:
            self._daemon.store.run("DELETE FROM many_round", ())
            return
        self._daemon.store.run(
            "INSERT INTO many_round(id, body, updated) VALUES (1, ?, ?)"
            " ON CONFLICT(id) DO UPDATE SET body = excluded.body, updated = excluded.updated",
            (json.dumps(body, ensure_ascii=False), clock.now_iso()),
        )

    def _set(self, drop: tuple[str, ...] = (), **what: Any) -> None:
        with self._lock:
            body = self._body()
            if body is not None:
                self._put({k: v for k, v in body.items() if k not in drop} | what)

    def roots(self) -> list[Body]:
        """The folders that were signed for."""
        return list((self._body() or {}).get("roots", []))

    # --- as the window reads it -----------------------------------------------------------------------------

    def view(self) -> ManyRound | None:
        with self._lock:
            body = self._body()
            if body is None:
                return None
            rows = stand.every(self._daemon)
            out: Body = {
                "state": body["state"],
                "n": len(rows),
                "done": sum(b["state"] in ("read", "cannot") for _, _, b in rows),
            }
            reading = next((s for s, _, b in rows if b["state"] == "reading"), None)
            if reading is not None and self._daemon.spaces.exists(reading):
                out["now"] = self._daemon.spaces.get(reading)["name"]
            out |= {k: body[k] for k in ("reason", "until") if body.get(k)}
            if n := len(self._to_undo(body)):
                out["undo"] = n
            if offer := body.get("offer"):
                out["offer"] = [{"folder": o["folder"], "name": o["name"]} for o in offer]
            return cast("ManyRound", out)

    def _to_undo(self, body: Body) -> list[str]:
        """What came in today and nobody has used since: no word was said there and nothing put in."""
        if body.get("day") != _today():
            return []
        ids = body.get("made", [])
        if not ids:
            return []
        marks = ",".join("?" * len(ids))
        used = {
            str(r["space_id"])
            for r in self._daemon.store.query(
                " UNION ".join(
                    f"SELECT space_id FROM {t} WHERE space_id IN ({marks})"
                    for t in (
                        "turns",
                        "records",
                        "files",
                        "memory",
                        "open_projects",
                        "apps",
                        "sites",
                        "pages",
                    )
                ),
                tuple(ids) * 8,
            )
        }
        there = {s for s, _, _ in stand.every(self._daemon)}
        return [i for i in ids if i in there and i not in used]

    # --- the paper ------------------------------------------------------------------------------------------

    def paper(self) -> ManyPaper:
        """What is signed: how many, who reads them, where the words go, and what it uses of the plan."""
        daemon = self._daemon
        rows, folder = self._list.ticked()
        n = len(rows)
        out: Body = {"n": n, "folder": folder, "calls": n, "tokens": n * TOKENS_EACH, "limits": []}
        try:
            engine_id, model = engine_mod.would_run(daemon, KeyStore(daemon.data_dir), "")
        except EngineError as e:
            return cast("ManyPaper", {**out, "engine": "", "model": "", "reason": e.reason})
        out |= {"engine": engine_mod.LABELS[engine_id], "model": model}
        if goes := _goes(engine_id, model):
            out["provider"] = goes
        try:
            engine = engine_for(daemon, "")
            out["model"] = engine.model
            if engine.simulated:
                out["simulated"] = True
        except EngineError as e:
            out["reason"] = e.reason
        plan = daemon.usage.plans.plan_for(daemon, engine_id)
        if plan is not None and plan["state"] == "ok":
            out["limits"] = [
                cast("ManyLimit", {k: w[k] for k in ("label", "used_pct", "resets_at") if k in w})
                for w in cast("list[dict[str, Any]]", plan["windows"])
                if "used_pct" in w
            ]
        if self._hold() is not None:
            out["held"] = True
        return cast("ManyPaper", out)

    def _to(self) -> str:
        """To whom the words would go now; "" when nowhere, or when no engine can run at all."""
        try:
            return _goes(*engine_mod.would_run(self._daemon, KeyStore(self._daemon.data_dir), ""))
        except EngineError:
            return ""

    def _hold(self) -> Any:
        daemon = self._daemon
        try:
            engine_id, model = engine_mod.would_run(daemon, KeyStore(daemon.data_dir), "")
        except EngineError:
            return None
        return daemon.usage.acting.hold(daemon, engine_id, model)

    def sign(self) -> Many:
        """The signature: each ticked folder is a project from now on, and she begins to read them."""
        with self._lock:
            rows, _ = self._list.ticked()
            if not rows:
                raise _bad("none")
            self._make(rows)
        self._daemon.events.publish(RESYNC)  # dozens came at once: the window reads them in one go
        self.go()
        return self._list.view()

    def _make(self, rows: list[Body]) -> list[str]:
        daemon, made = self._daemon, []
        root = self._list.root()
        with daemon.store.tx():
            for row in rows:
                space_id = daemon.spaces.create({"name": facts.cut(row["name"], NAME_MAX)})["id"]
                _add(daemon, space_id, root / row["folder"], _first(row, root))
                made.append(space_id)
            old = self._body() or {}
            day, roots = _today(), {r["root"]: r for r in old.get("roots", [])}
            kept = old.get("made", []) if old.get("day") == day else []
            known = set(roots.get(str(root), {}).get("known", [])) | self._list.known()
            roots[str(root)] = {"root": str(root), "known": sorted(known)}
            self._put(
                {
                    **{k: v for k, v in old.items() if k == "offer"},
                    "state": "running",
                    "to": self._to(),
                    "day": day,
                    "made": [*kept, *made],
                    "roots": list(roots.values()),
                    "checked": clock.now_iso(),
                }
            )
            self._list.signed(rows)
        return made

    # --- the reading ----------------------------------------------------------------------------------------

    def go(self) -> None:
        """Begins, or goes on where it stopped."""
        with self._lock:
            if self._body() is None or (self._stop is not None and not self._stop.is_set()):
                return
            for space_id, _, body in stand.every(self._daemon):  # one she was in the middle of when she ended
                if body["state"] == "reading":
                    stand.change(self._daemon, space_id, {"state": "waiting"})
            self._set(("reason", "until"), state="running")
            stop = self._stop = threading.Event()
        self._thread = RUNNER(lambda: self._work(stop))

    def resume(self) -> None:
        """At the start of the daemon: what ran or was held goes on."""
        body = self._body()
        if body is not None and body["state"] in ("running", "held"):
            self.go()

    def halt(self) -> None:
        """The person said stop: the one she reads now is read again later."""
        with self._lock:
            if self._stop is not None:
                self._stop.set()
                self._stop = None
            body = self._body()
            if body is not None and body["state"] in ("running", "held"):
                self._set(("reason", "until"), state="stopped")
            for space_id, _, one in stand.every(self._daemon):
                if one["state"] == "reading":
                    stand.change(self._daemon, space_id, {"state": "waiting"})

    def shutdown(self) -> None:
        """No call outlives her. The round stays as it was, and goes on with the next start."""
        with self._lock:
            stop, thread, self._stop = self._stop, self._thread, None
        if stop is not None:
            stop.set()
        if thread is not None:
            thread.join(15)

    def _work(self, stop: threading.Event) -> None:
        reason: Phrase | None = None
        try:
            fails = 0
            while (found := self._next()) is not None:
                self._room(stop)
                space_id, folder, body = found
                if (to := self._to()) and to != (self._body() or {}).get("to"):  # another than was signed for
                    self._set(asks=to)
                    reason = phrase("many.other", provider=to)
                    break
                try:
                    self._one(space_id, folder, body, stop)
                    fails = 0
                except EngineError as e:
                    if stop.is_set():
                        raise _Over from None
                    stand.change(self._daemon, space_id, {"state": "waiting"})
                    self._told(space_id)
                    fails += 1
                    if fails >= FAILS_MAX:
                        reason = phrase("many.engine", reason=e.reason)
                        break
        except (_Over, sqlite3.ProgrammingError):  # stopped, or she is closed: what stands stays
            return
        except Exception:
            log.exception("reading the projects broke")
            reason = phrase("many.broke")
        with self._lock:
            if self._stop is not stop:  # another one took over
                return
            self._stop = None
            if reason is not None:
                self._set(state="stopped", reason=reason)
            else:
                self._set(("reason", "until"), state="done")

    def _next(self) -> tuple[str, Path, Body] | None:
        """What is going on comes first, then what sleeps, then what is over; each the liveliest first."""
        order = {"going": 0, "asleep": 1, "done": 2}
        waiting = [x for x in stand.every(self._daemon) if x[2]["state"] == "waiting"]
        return min(waiting, key=lambda x: order[x[2]["group"]], default=None)

    def _room(self, stop: threading.Event) -> None:
        """Waits while the plan or the budget has no room for what can wait (ADR 0072)."""
        told = False
        while (hold := self._hold()) is not None:
            if not told:
                until = {"until": hold["until"]} if "until" in hold else {}
                self._set(("until",), state="held", reason=phrase("many.held"), **until)
                told = True
            if stop.wait(HELD_EVERY_S):
                raise _Over
        if stop.is_set():
            raise _Over
        if told:
            self._set(("reason", "until"), state="running")

    def _one(self, space_id: str, folder: Path, body: Body, stop: threading.Event) -> None:
        daemon = self._daemon
        if not folder.is_dir():
            self._keep(space_id, {"state": "cannot", "reason": phrase("many.away"), "gone": True})
            return
        if not stand.change(daemon, space_id, {"state": "reading"}):
            return
        self._told(space_id)
        name = daemon.spaces.get(space_id)["name"]
        sent = ask.material(folder, body)
        lines = language.json_lines(language.of(daemon.settings))
        asked = ask.messages(name, sent, _today(), lines)
        engine, answer = engine_for(daemon, space_id), None
        with call_limits(CallLimits(CALL_S, stop)):
            for _ in range(2):  # an answer that is none is asked for once more
                called = call_measured(daemon, engine, space_id, asked, "design", "many")
                if (answer := ask.read(called.text)) is not None:
                    break
        if stop.is_set():
            raise _Over
        if answer is None:
            self._keep(space_id, {"state": "cannot", "reason": phrase("many.unread")})
            return
        stands, following = answer
        done: Body = {"state": "read", "stands": stands, "read": clock.now_iso()}
        if following:
            done["next"] = following
        if engine.simulated:
            done["simulated"] = True
        self._keep(space_id, done)

    def _keep(self, space_id: str, what: Body) -> None:
        old = ("stands", "next", "read", "simulated", "reason", "moved")
        stand.change(self._daemon, space_id, what, () if what["state"] == "cannot" else old)
        self._told(space_id)

    def _told(self, space_id: str) -> None:
        self._daemon.events.publish({"type": "space_changed", "space_id": space_id})

    # --- what the person does -------------------------------------------------------------------------------

    def act(self, asked: Body) -> Many:
        act, space_id = asked.get("act"), asked.get("space_id")
        if self._body() is None:
            raise _bad("gone", 409)
        if act == "stop":
            self.halt()
        elif act == "go":
            with self._lock:  # pressed beside the sentence that says to whom they go now
                if to := (self._body() or {}).get("asks"):
                    self._set(("asks",), to=to)
            self.go()
        elif act == "undo":
            self.undo()
        elif act in ("accept", "decline"):
            self._answer(act, asked.get("folder"))
        elif act in ("again", "group") and isinstance(space_id, str):
            found = stand.one(self._daemon, space_id)
            if found is None:
                raise ApiError("unknown_ref", said("many.gone"))
            if act == "again":
                if found[1]["state"] == "reading":
                    raise _bad("reading", 409)
                stand.change(self._daemon, space_id, {"state": "waiting"}, ("reason", "gone"))
                self.go()
            elif asked.get("group") in ("going", "asleep", "done"):
                word = {"group": asked["group"], "by": "you", "said": clock.now_iso()}
                stand.change(self._daemon, space_id, word, ("sign",))
            else:
                raise ApiError("bad_request", "send one of the groups")
            self._told(space_id)
        else:
            raise ApiError("bad_request", "send an act of ManyRoundBody with what it needs")
        return self._list.view()

    def undo(self) -> None:
        """Takes back what came in today, but for what was used since. The list stands as it was."""
        self.halt()
        with self._lock:
            body = self._body() or {}
            for space_id in self._to_undo(body):
                erase(self._daemon, space_id)
            if stand.every(self._daemon):
                self._set(made=[], state="done" if self._next() is None else "stopped")
            else:
                self._put(None)
            self._list.unsign()
        self._daemon.events.publish(RESYNC)

    # --- a new folder beside the others ---------------------------------------------------------------------

    def offer(self, found: list[Body]) -> None:
        """Tells of new folders, and never of the same one again."""
        with self._lock:
            body = self._body()
            if body is None:
                return
            roots = {r["root"]: r for r in body["roots"]}
            for one in found:
                at = roots[one["root"]]
                at["known"] = sorted({*at["known"], one["folder"]})
            self._put({**body, "offer": [*body.get("offer", []), *found]})
        self._daemon.events.publish(RESYNC)

    def _answer(self, act: str, folder: Any) -> None:
        with self._lock:
            body = self._body() or {}
            offer = body.get("offer", [])
            one = next((o for o in offer if o["folder"] == folder), None)
            if one is None:
                raise _bad("gone", 409)
            self._set(offer=[o for o in offer if o is not one])
            if act == "accept":
                root = Path(one["root"])
                with self._daemon.store.tx():
                    space_id = self._daemon.spaces.create({"name": facts.cut(one["name"], NAME_MAX)})["id"]
                    _add(self._daemon, space_id, root / one["folder"], _first(one["row"], root))
                    today = body.get("day") == _today()
                    self._set(day=_today(), made=[*(body["made"] if today else []), space_id])
        if act == "accept":
            self._told(space_id)
            self.go()


def _add(daemon: Daemon, space_id: str, folder: Path, body: Body) -> None:
    """Its row, and beside it its days and what code found by its names."""
    worked, names, now = body.pop("days"), body.pop("names"), clock.now().timestamp()
    more = days.told(worked, now, body["group"])
    if notes := inventory.notes(names, now, body["group"]):
        more["notes"] = notes
    stand.add(daemon, space_id, folder, body | more)
    days.keep(daemon, space_id, worked)
    inventory.keep(daemon, space_id, names)


def _first(row: Body, root: Path) -> Body:
    """A project's row as it stands when it comes in: what the list said of it, with all its parts."""
    from athena.many.checklist import total

    out: Body = {k: row[k] for k in ("line", "made_of", "newest", "group", "by") if k in row}
    out |= total(row) | {"versions": bool(row.get("versions")), "state": "waiting", "came": clock.now_iso()}
    parts = [p["folder"] for p in row["parts"] if p["why"] in ("half", "you")]
    if parts:
        out["parts"] = [str(root / p) for p in parts]
    if out["by"] == "you":
        out["said"] = clock.now_iso()
    return out

"""Who decides (docs/concepts/swarms): one signed plan, several contained agents, and Athena alone starting,
judging, joining and changing the plan inside what was signed.

A swarm is a row, and the row is the one truth. Whatever happens (an end heard, a Stop, an hour gone) only
changes it, and the two loops ask it anew what is to be done: `start_next` gives work out, `settle_next` is
the desk, which judges, joins, checks chapters and hands over, one thing at a time, so only one hand joins.
The reading of what came in goes on side by side (`ahead.py`), also while the desk joins, and what is ready by
then goes in together (`_together`): setting a copy up to try it on costs more than the tests do.
Neither remembers why it was woken. What is to happen is written down before it is done, so after a crash it
is done once more or not at all, never twice.

Locks, always in this order: `Runs.at_folder`, `_lock`, the store's."""

from __future__ import annotations

import contextlib
import json
import logging
import threading
from collections.abc import Callable, Collection, Iterator, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena import engine as engine_mod
from athena.admission import admit
from athena.calls import Called, call_measured
from athena.codes import Said, said
from athena.contracts import (
    GoalStatus,
    PieceKind,
    RunCheck,
    Swarm,
    SwarmChapter,
    SwarmDevice,
    SwarmPiece,
    Swarms,
    SwarmTry,
    SwarmUsed,
    TryStatus,
)
from athena.engine import Engine, EngineError
from athena.engine.cli import CallLimits, call_limits
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.openwork import reader
from athena.openwork import store as openwork
from athena.openwork.facts import cut, is_test, own_tests
from athena.runs import reading
from athena.runs.brief import branch_name
from athena.runs.git import Git, GitError
from athena.runs.output import anew
from athena.runs.service import COMMIT_CHARS, PlanUse
from athena.runs.store import Run, RunTable
from athena.swarm import ahead, away, by_file, here, join, judge, plan, replan, row
from athena.swarm.hands import Bench, Hands, Order, Outcome, Room
from athena.swarm.join import Join
from athena.swarm.moves import HERE, Move, State, next_moves
from athena.swarm.research import Research
from athena.swarm.store import GOES, LIVE, OPEN, Kept, SwarmTable
from athena.swarm.ways import Way

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: How often a swarm that works is looked at when nothing is heard: its time, the plan, a computer gone.
TICK_S = 30.0
#: How long after something could not be done now (no engine, the instrument in the way) it is tried again.
RETRY_S = 60.0
#: How long the answer to "can agents be contained here" is told on, before the instrument is asked again.
ABLE_S = 300.0
#: A try not heard of for this many times its own minutes, and `swarm_lost_minutes` more, is lost.
OVERDUE = 2
#: The seconds a swarm works before its time is written down when nothing else is.
WRITE_S = 60.0
#: How long the desk waits for a look before it asks the row again.
LOOK_S = 5.0
#: How long closing waits for the loops.
CLOSE_WAIT_S = 30.0


@dataclass(frozen=True)
class Tools:
    here: Hands
    bench: Bench
    away: Callable[[str], Hands]


def hands_of(daemon: Daemon) -> Tools:
    """Who works and what checks, on this computer and on paired ones."""
    return Tools(here.HereHands(daemon), here.HereBench(daemon), lambda peer: away.AwayHands(daemon, peer))


def engine_for(daemon: Daemon, space_id: str) -> Engine:
    """The engine that plans, reads changes and decides: the project's. Its code goes to nobody else: a yes to
    another maker's model is for one question at a time (ADR 0135)."""
    return engine_mod.for_daemon(daemon, KeyStore(daemon.data_dir), space_id=space_id)


#: Starts work of its own that nobody waits for; a test puts one that works at once.
RUNNER: Callable[[Callable[[], None]], None] = lambda work: threading.Thread(  # noqa: E731
    target=work, name="swarm-plan", daemon=True
).start()


class Conductor:
    """See the module. `tools` and `use` are given by a test; `alone`: no loop of its own starts.

    What a swarm does with what its agents bring is its `Way`: this class is itself the one of a swarm that
    builds, and `Research` the one of a question."""

    kinds: tuple[PieceKind, ...] = ("yardstick", "build")

    def __init__(
        self,
        tools: Tools | None = None,
        use: Callable[[str, bool], PlanUse] | None = None,
        *,
        alone: bool = False,
    ) -> None:
        self._daemon: Daemon | None = None
        self._tools = tools
        self._use = use
        self._alone = alone
        self._lock = threading.RLock()  # one change of a row at a time
        self._one_whole = threading.Lock()
        self._looking = threading.Lock()  # one begins looks at a time, from the row as it is then
        self._most_together: dict[str, int] = {}  # after some that went in together failed
        self._cuts: dict[str, threading.Event] = {}  # ends what the desk does for a swarm
        self._known: set[str] = set()  # the swarms whose tries were asked after since this start
        self._began: dict[str, float] = {}  # when a try was first seen, in seconds awake
        self._pace: dict[str, float] = {}  # when each row was last written, in seconds awake
        self._not_before = 0.0  # the desk rests until then
        self._able: tuple[float, Said | None] | None = None
        self._wake = (threading.Event(), threading.Event())
        self._loops: list[threading.Thread] = []
        self._closing = False
        self._research = Research(self)
        self._ahead = None if alone else ahead.Ahead(lambda: self._number("swarm_workers"))

    # --- the daemon's life ----------------------------------------------------------------------------

    def bind(self, daemon: Daemon) -> None:
        self._daemon = daemon

    def start(self) -> None:
        """What a closed app left: a plan it was drafting is drafted again, a signed swarm goes on."""
        for kept in self._table().standing(("drafting",)):
            RUNNER(lambda swarm_id=kept.id: self._draft(swarm_id))  # type: ignore[misc]
        self._nudge()

    def shutdown(self) -> None:
        """Ends the agents on this computer; what they came to is not taken for an end. A paired computer
        works on."""
        self._closing = True
        if self._daemon is not None:
            here.close(self._daemon)
        with self._lock:
            for cut_ in self._cuts.values():
                cut_.set()
        if self._daemon is not None and self._tools is not None:
            for kept in self._table().standing():
                for one in kept.running():
                    if kept.held[one["id"]]["device"] == HERE:
                        self._stop_try(HERE, one["id"])
        for event in self._wake:
            event.set()
        for loop in self._loops:
            if loop is not threading.current_thread():
                loop.join(CLOSE_WAIT_S)

    def _nudge(self) -> None:
        """Something changed: both loops look. They are there from the first swarm that is signed on."""
        if self._closing or self._daemon is None:
            return
        if not self._alone and not self._loops and self._table().standing():
            with self._lock:
                if not self._loops:
                    steps = (("swarm-start", self.start_next), ("swarm-desk", self.settle_next))
                    self._loops = [
                        threading.Thread(target=self._loop, args=(n, step), name=name, daemon=True)
                        for n, (name, step) in enumerate(steps)
                    ]
                    for loop in self._loops:
                        loop.start()
        for event in self._wake:
            event.set()

    def _loop(self, n: int, step: Callable[[], bool]) -> None:
        while not self._closing:
            try:
                self._wake[n].wait(TICK_S if self.going() else None)
                self._wake[n].clear()
                while not self._closing and step():
                    pass
            except Exception as e:  # a loop that ends would leave the swarm standing for ever
                log.warning("a swarm's step broke (%s)", type(e).__name__, exc_info=True)

    def going(self) -> bool:
        """Whether a signed swarm is not over: no other swarm starts meanwhile."""
        return self._daemon is not None and bool(self._table().standing())

    def holds(self, space_id: str) -> bool:
        """Whether that swarm is in this project: no ordinary run starts there meanwhile."""
        return self._daemon is not None and any(k.space_id == space_id for k in self._table().standing())

    def at_work(self) -> str | None:
        """The project a swarm works in now. One that waits for the person or for the plan takes no place."""
        among = self._table().standing(("working", "finishing")) if self._daemon is not None else []
        return among[0].space_id if among else None

    def working(self) -> bool:
        """Whether the computer has to stay awake for one: not for one that waits for the person."""
        return self._daemon is not None and any(
            kept.status in ("working", "finishing") or (kept.status == "paused" and kept.place.get("opens"))
            for kept in self._table().standing()
        )

    def goals(self) -> set[tuple[str, str]]:
        return self._table().goals() if self._daemon is not None else set()

    # --- what the routes ask --------------------------------------------------------------------------

    def view(self, space_id: str) -> Swarms:
        if not self._need().spaces.exists(space_id):
            raise ApiError("unknown_ref", "no such project")
        why = said("swarms.busy") if self.going() else self._way_in(space_id).why_not(space_id)
        out: Swarms = {"swarms": [k.wire() for k in self._table().of_space(space_id)], "able": why is None}
        if why is not None:
            out["reason"], out["reason_code"] = why.text, why.code
        return out

    def why_not(self, space_id: str, *, fresh: bool = False) -> Said | None:
        """Why no swarm can start in a project. Whether agents can be contained is asked last: it takes a
        moment, so its answer is told on for a while."""
        daemon = self._need()
        if daemon.spaces.phase(space_id) == "closed":
            return said("swarms.closed")
        if daemon.settings.local_only():
            return said("runs.local_only")
        folder = openwork.folder_of(daemon, space_id)
        if daemon.data_dir is None or folder is None:
            return said("runs.not_adopted")
        if not folder.is_dir():
            return said("runs.merge_no_folder")
        return self.able(fresh=fresh)

    def able(self, *, fresh: bool = False) -> Said | None:
        if fresh or self._able is None or clock.awake_s() - self._able[0] > ABLE_S:
            self._able = (clock.awake_s(), self._hands().bench.able(fresh=fresh))
        return self._able[1]

    def _way_in(self, space_id: str) -> Way:
        """What a new swarm of a project does: one without a folder has nothing to build in."""
        return self if openwork.folder_of(self._need(), space_id) is not None else self._research

    def _way(self, kept: Kept) -> Way:
        return self if kept.body["goal"] else self._research

    def asked(self, space_id: str, body: Mapping[str, Any]) -> tuple[str, str, dict[str, Any]]:
        if body.get("question") is not None:
            raise ApiError("bad_request", said("swarms.no_research"))
        goal = self._goal_of(space_id, str(body.get("goal") or ""))
        return goal["id"], goal["title"], {}

    def draft(self, space_id: str, body: dict[str, Any]) -> Swarm:
        """A plan for a goal of the roadmap, or for a question, drafted in the background."""
        daemon = self._need()
        admit(daemon, space_id, "no agent runs in it")
        way = self._way_in(space_id)
        if (why := way.why_not(space_id)) is not None:
            raise ApiError("engine_unavailable", why)
        goal, title, place = way.asked(space_id, body)
        with self._lock, daemon.store.tx():
            if any(k.status in OPEN for k in self._table().of_space(space_id)):
                raise ApiError("bad_request", said("swarms.there"))
            kept = Kept(
                clock.mint("swarm_"),
                space_id,
                "drafting",
                clock.now_iso(),
                {
                    "goal": goal,
                    "title": title,
                    "pieces": [],
                    "chapters": [],
                    "limits": plan.limits_of(daemon, []),
                    "devices": [],
                    "test_with": [],
                    "rev": 0,
                    "decisions": [],
                },
                place,
            )
            self._table().insert(kept)
        self._tell(space_id)
        RUNNER(lambda: self._draft(kept.id))
        return self.get(kept.id).wire()

    def get(self, swarm_id: str) -> Kept:
        kept = self._table().get(swarm_id)
        if kept is None:
            raise ApiError("unknown_ref", "no such swarm")
        return kept

    def change(self, swarm_id: str, body: dict[str, Any]) -> Swarm:
        """What the person makes of the plan before the signature. A plan that breaks a rule is refused whole,
        with the first thing that is wrong."""
        most, tries = self._number("swarm_attempts_max"), self._number("swarm_tries")
        with self._change(swarm_id) as kept:
            if kept.status != "to_sign":
                raise ApiError("bad_request", said("swarms.not_open"))
            way = self._way(kept)
            kept.body["rev"] += 1
            kept.body.pop("reason", None)
            kept.body.pop("reason_code", None)
            if "chapters" in body:
                kept.body["chapters"] = plan.chapters_from(body["chapters"], kept.body["chapters"])
            if "pieces" in body:
                kept.body["pieces"] = plan.pieces_from(body["pieces"], kept.pieces, way.kinds)
            if {"chapters", "pieces"} & body.keys():
                if wrong := way.faults(kept.pieces, kept.body["chapters"], most):
                    raise ApiError("bad_request", wrong[0])
                kept.body["limits"] = plan.within_range(kept.body["limits"], kept.pieces, tries)
            if "limits" in body:
                kept.body["limits"] = plan.limits_from(body["limits"], kept.pieces, tries)
            if "test_with" in body:
                kept.body["test_with"] = plan.test_with_from(body["test_with"])
            if "devices" in body:
                chosen = body["devices"]
                if not isinstance(chosen, list) or not all(isinstance(d, str) for d in chosen):
                    raise ApiError("bad_request", "devices is a list of ids")
                kept.body["devices"] = self._devices(kept.space_id, set(chosen))
        return self.get(swarm_id).wire()

    def sign(self, swarm_id: str, rev: int) -> Swarm:
        """The person's one yes to the whole plan, as it was when they read it (`rev`). Everything that was
        looked at when it was drafted is looked at again: hours may lie between. Only the window's route
        comes here."""
        daemon = self._need()
        before = self.get(swarm_id)
        if before.status != "to_sign":
            raise ApiError("bad_request", said("swarms.not_open"))
        admit(daemon, before.space_id, "no agent runs in it")
        way = self._way(before)
        if (why := way.why_not(before.space_id, fresh=True)) is not None:
            raise ApiError("engine_unavailable", why)
        try:
            self._reads(before.space_id)
        except judge.Unable as e:
            raise ApiError("engine_unavailable", e.why) from None
        devices = self._devices(before.space_id, {d["id"] for d in before.body["devices"] if d["chosen"]})
        read = {d["id"]: d["workers"] for d in before.body["devices"]}
        for device in devices:  # as many as the person read, however many it has room for by now
            device["workers"] = read.get(device["id"], device["workers"])
        with way.ground(before) as ground:
            self._signed(before, rev, ground, devices)
        self._known.add(swarm_id)
        openwork.announce(daemon, before.space_id)
        self._nudge()
        return self.get(swarm_id).wire()

    def _signed(self, before: Kept, rev: int, ground: dict[str, Any], devices: list[SwarmDevice]) -> None:
        daemon = self._need()
        with self._change(before.id) as kept:
            way = self._way(kept)
            if self._closing:
                raise ApiError("space_busy", said("runs.closing"))
            if kept.status != "to_sign":
                raise ApiError("bad_request", said("swarms.not_open"))
            if kept.body["rev"] != rev or kept.body != before.body:
                raise ApiError("bad_request", said("swarms.changed"))
            if self.going():
                raise ApiError("space_busy", said("swarms.busy"))
            alone = self._number("runs_at_once") == 1
            if daemon.runs.working(None if alone else kept.space_id):
                raise ApiError("space_busy", said("swarms.run_works"))
            if (full := daemon.runs.full(kept.space_id)) is not None:
                raise ApiError("space_busy", full)
            more = way.takes(kept)
            most = self._number("swarm_attempts_max")
            if wrong := way.faults(kept.pieces, kept.body["chapters"], most):
                raise ApiError("bad_request", wrong[0])
            tries = self._number("swarm_tries")
            plan.limits_from(kept.body["limits"], kept.pieces, tries)
            kept.body["devices"], kept.body["signed"] = devices, clock.now_iso()
            kept.status = "working"
            kept.place = {
                "own_tokens": kept.place.get("own_tokens", 0),
                **ground,
                **more,
                "named": self._named(kept),  # as the agents are told them
                "joins": [],
                "rounds": tries,
                "tries": {},
                "pieces": {},
                "checked": {},
            }

    @contextlib.contextmanager
    def ground(self, kept: Kept) -> Iterator[dict[str, Any]]:
        daemon = self._need()
        with daemon.runs.at_folder(kept.space_id) as (git, top):
            try:
                branch, start = daemon.runs.start_of(git, top, kept.space_id)
            except GitError as e:
                raise ApiError("bad_request", said("runs.no_copy", why=str(e))) from None
            yield {
                "repo": str(top),
                "base": start.at,
                "tip": start.tip,
                "base_branch": branch,
                "builds_on": [run.id for run in start.on],
                "left_out": [run.id for run in start.without],
                "head": start.at,
            }

    def takes(self, kept: Kept) -> dict[str, Any]:
        goal = self._goal_of(kept.space_id, str(kept.body["goal"]))
        if not kept.body["test_with"]:
            raise ApiError("bad_request", said("swarms.no_test_with", slot=by_file.FILES))
        openwork.move_goal(self._need(), kept.space_id, goal["id"], "running")
        return {
            "was": goal["status"],
            "asked": {"title": goal["title"], "done_when": goal["done_when"]},
            "branch": branch_name(f"swarm {goal['title']}", kept.id),
        }

    def faults(
        self, pieces: Sequence[SwarmPiece], chapters: Sequence[SwarmChapter], attempts_max: int
    ) -> list[Said]:
        return plan.faults(pieces, chapters, attempts_max)

    def stop(self, swarm_id: str, *, hand_over: bool) -> Swarm:
        """The person's Stop. What is joined is handed over or dropped, as they say; nothing goes on. A plan
        that is not signed yet is dropped."""
        self._need()
        self._end(swarm_id, said("swarms.stopped"), hand_over=hand_over)
        return self.get(swarm_id).wire()

    def answer(self, swarm_id: str, question: str, option: int) -> Swarm:
        with self._change(swarm_id) as kept:
            asked = kept.body.get("question")
            if asked is None or asked["id"] != question or kept.status not in GOES:
                raise ApiError("bad_request", said("swarms.no_question"))
            if not 0 <= option < len(row.OPTIONS):
                raise ApiError("bad_request", "option is the place of one of the answers")
            piece = kept.piece(asked["piece"])
            assert piece is not None
            piece.pop("reason", None)
            piece.pop("reason_code", None)
            del kept.body["question"]
            if option != 1:
                piece["status"] = "waiting"
                kept.about(piece["id"])["rounds"] = 0
            else:
                row.drop(kept, piece["id"], said("swarms.piece.left_out"))
            if kept.status == "asking":
                kept.status = "working"
            row.ask_next(kept)
        if option == 2:
            self._end(swarm_id, said("swarms.over.answer"), hand_over=True)
        self._nudge()
        return self.get(swarm_id).wire()

    # --- a project going away -------------------------------------------------------------------------

    def close_space(self, space_id: str) -> None:
        for kept in self._table().of_space(space_id):
            if kept.status in OPEN:
                with contextlib.suppress(ApiError):
                    self._end(kept.id, said("swarms.closed"), hand_over=False)

    def held(self, space_id: str) -> list[Kept]:
        """A project's swarms that are not over, read before it is erased (their rows go with it)."""
        if self._daemon is None or not space_id:
            return []
        return [kept for kept in self._table().of_space(space_id) if kept.status in OPEN]

    def forget_space(self, swarms: Sequence[Kept]) -> None:
        """After a project was erased: ends its agents. Commits of its work stay in the person's repository,
        on the swarm's branch, as a run's do."""
        for kept in swarms:
            self._cut_off(kept.id)
            for one in kept.running():
                self._stop_try(kept.held[one["id"]]["device"], one["id"])

    # --- drafting -------------------------------------------------------------------------------------

    def _draft(self, swarm_id: str) -> None:
        daemon = self._need()
        kept = self._table().get(swarm_id)
        if kept is None or kept.status != "drafting":
            return
        found: plan.Plan | None = None
        ways: list[str] = []
        why = said("swarms.draft_broke")
        try:
            engine = engine_for(daemon, kept.space_id)
            found, ways = self._way(kept).drafted(kept, engine, lambda called: self._spent(swarm_id, called))
        except EngineError as e:
            why = said("swarms.draft_failed", why=e.reason)
        except ApiError as e:
            why = Said(e.reason, e.code) if e.code else said("swarms.draft_failed", why=e.reason)
        except (GitError, OSError) as e:
            log.warning("a swarm was not drafted (%s)", type(e).__name__)
        except Exception:  # it must never stay drafting
            log.exception("drafting a swarm broke")
        devices = self._devices(kept.space_id, set()) if found is not None else []
        with contextlib.suppress(ApiError), self._change(swarm_id) as kept:
            if kept.status != "drafting":
                return
            if found is None:
                row.over(kept, "failed", why)
                return
            kept.status = "to_sign"
            if isinstance(alone := plan.one_would_do(found), Said):
                kept.body |= {"alone": alone.text, "alone_code": alone.code}
            elif alone:
                kept.body["alone"] = alone
            kept.body |= {
                "title": found.title,
                "pieces": found.pieces,
                "chapters": found.chapters,
                "limits": plan.limits_of(daemon, found.pieces),
                "devices": devices,
                "test_with": ways,
                "rev": kept.body["rev"] + 1,
            }

    def drafted(
        self, kept: Kept, engine: Engine, spent: Callable[[Called], None]
    ) -> tuple[plan.Plan, list[str]]:
        daemon, ways = self._need(), list[str]()
        git, top = daemon.runs.folder(kept.space_id)
        folder = openwork.folder_of(daemon, kept.space_id) or top
        road = openwork.roadmap(daemon, kept.space_id)
        goal = self._goal_of(kept.space_id, str(kept.body["goal"]))
        if folder.resolve() == Path(top).resolve():  # a test file is named from the repository's top
            ways = list(by_file.test_with(road, folder, []))[: plan.TEST_WITH_MAX]
        from athena.buildup import adopt  # here: it is built on modules that are built on the daemon

        files = list(git.held(top, "HEAD"))
        asked = plan.Asked(
            goal,
            next((p for p in road["priorities"] if p["id"] == goal["priority"]), None),
            files,
            reader.read(folder.resolve(strict=True), adopt.limits(daemon)),
            ways,
            self._number("swarm_attempts_max"),
            plan.named_in(goal, files, Path(top).resolve()),
            daemon.usage.params.on("swarm_tests_apart"),
        )
        if engine.simulated:
            return plan.by_rule(asked), ways
        return plan.by_engine(daemon, engine, kept.space_id, asked, spent), ways

    def _goal_of(self, space_id: str, goal_id: str) -> Any:
        daemon = self._need()
        goal = next((g for g in openwork.roadmap(daemon, space_id)["goals"] if g["id"] == goal_id), None)
        if goal is None:
            raise ApiError("unknown_ref", "no such goal")
        if (device := RunTable(daemon.store).held_elsewhere(space_id).get(goal_id)) is not None:
            raise ApiError("bad_request", said("both.goal_elsewhere", device=daemon.both.name_of(device)))
        if goal["status"] not in ("proposed", "queued", "failed"):
            raise ApiError("bad_request", said("runs.goal_not_ready"))
        if goal_id in RunTable(daemon.store).waiting(space_id):
            raise ApiError("bad_request", said("runs.goal_waiting"))
        return goal

    def _devices(self, space_id: str, chosen: set[str]) -> list[SwarmDevice]:
        """The paired computers that may be sent work, as they stand now. It is work on a repository:
        a question is none of theirs."""
        peers, tools = self._need().peers, self._hands()
        if peers is None or openwork.folder_of(self._need(), space_id) is None:
            return []
        out: list[SwarmDevice] = []
        for peer in peers.registry.rows():
            if "work" not in peer.grants:
                continue
            try:
                room = tools.away(peer.peer_id).room(space_id)
            except Exception as e:  # one that does not answer never keeps the plan from being read
                log.info("a paired computer was not asked for room (%s)", type(e).__name__)
                room = Room(0, said("swarms.device_silent"))
            one: SwarmDevice = {
                "id": peer.peer_id,
                "name": peer.name,
                "ready": room.free > 0,
                "workers": room.free,
                "chosen": peer.peer_id in chosen,
            }
            if room.why is not None:
                one["reason"], one["reason_code"] = room.why.text, room.why.code
            out.append(one)
        return out

    # --- giving work out ------------------------------------------------------------------------------

    def start_next(self) -> bool:
        """Starts one piece, or says why none starts. True when it did something, so it looks once more."""
        kept = self._live()
        if kept is None or kept.status == "finishing" or self._closing or self._need().renewal.holds():
            return False
        try:
            if kept.id not in self._known:
                self._ask_after(kept)
                return True
            if self._overdue(kept):
                return True
            self._look_on(kept)
            if self._passed(kept) >= WRITE_S:  # so a crash forgets little of the time it used
                with self._change(kept.id) as kept:
                    pass
            if kept.place.get("resting"):  # the desk cannot work now: nothing new is made for it
                if kept.status == "working" and not kept.running():  # the last agent is back meanwhile
                    with self._change(kept.id) as now:
                        self._goes(now)
                        now.status = "paused"
                return False
            if self._need().settings.local_only():
                return self._pause(kept.id, said("runs.local_only"))
            rooms = self._rooms(kept)
            moves = next_moves(self._state(kept, rooms))
            if moves.held == "room":
                self._need().room.held()  # a full computer: its record says that work waited
            if not moves.now:
                return self._stands(kept.id, moves.held, rooms)
            if (stops := self._past_the_line(kept)) is not None:
                return stops
            full = None if kept.running() else self._need().runs.full(kept.space_id)
            if full is not None:  # it had waited, and other projects took the places since
                return self._pause(kept.id, full)
            return self._begin(kept.id, moves.now[0], rooms)
        except judge.Unable as e:
            return self._pause(kept.id, e.why)
        except (row.Moved, ApiError) as e:
            log.info("a swarm's step was let go (%s)", type(e).__name__)
            return False

    def _rooms(self, kept: Kept) -> dict[str, Room]:
        """How many agents more each computer takes, within what was signed for this one."""
        tools = self._hands()
        at_work = [kept.held[t["id"]]["device"] for t in kept.running()]
        here = tools.here.room(kept.space_id)
        signed = kept.body["limits"]["workers"] - at_work.count(HERE)
        out = {HERE: Room(max(0, min(here.free, signed)), here.why)}
        for device in kept.body["devices"]:
            if not device["chosen"]:
                continue
            try:
                room = tools.away(device["id"]).room(kept.space_id)
            except Exception as e:
                log.info("a paired computer was not asked for room (%s)", type(e).__name__)
                room = Room(0, said("swarms.device_silent"))
            signed = device["workers"] - at_work.count(device["id"])  # what the plan said when it was signed
            out[device["id"]] = Room(max(0, min(room.free, signed)), room.why)
        return out

    def _state(self, kept: Kept, rooms: Mapping[str, Room]) -> State:
        ended = [int(one["spent"]) for one in kept.held.values() if one.get("counted")]
        first = int(self._need().usage.params.number("swarm_try_tokens") * plan.MILLION)
        limits = kept.body["limits"]
        first = min(first, limits["tokens_max"] // limits["workers"])  # a small limit still starts something
        share = sum(ended) // len(ended) if ended else first
        free = {device: room.free for device, room in rooms.items()}
        return State(kept.pieces, kept.body["limits"], self._used(kept), free, max(1, share))

    def _used(self, kept: Kept) -> SwarmUsed:
        """`kept.used()` with the seconds that are not written yet."""
        used = kept.used()
        used["minutes"] = int((kept.place.get("awake_s", 0.0) + self._passed(kept)) // 60)
        return used

    def _past_the_line(self, kept: Kept) -> bool | None:
        """The plan's own limit, read before every start (while it keeps a swarm waiting, a reading some
        minutes old does). None: there is room. A plan that opens again before the signed time is over is
        waited for; else what there is is handed over."""
        fresh = not kept.place.get("opens")
        use = self._use or (
            lambda space_id, again: self._need().runs.plan_use("codex", space_id, again=again)
        )
        try:
            found = use(kept.space_id, fresh)
        except ApiError as e:
            return self._pause(
                kept.id, Said(e.reason, e.code) if e.code else said("swarms.git", why=e.reason)
            )
        if not found.past:
            return None
        if kept.running() or any(p["status"] == "judging" for p in kept.pieces):
            return False  # what works ends first
        why = said("swarms.plan_full", pct=int(found.used or 0), line=int(found.line))
        left = kept.body["limits"]["minutes_max"] - self._used(kept)["minutes"]
        if found.opens is not None and found.opens <= clock.now() + timedelta(minutes=left):
            return self._pause(kept.id, why, found.opens)
        with self._change(kept.id) as kept:
            self._goes(kept)
            row.finish(kept, why)
        self._wake[1].set()
        return True

    def _pause(self, swarm_id: str, why: Said, opens: datetime | None = None, *, desk: bool = False) -> bool:
        """Nothing new starts, and the window says why. Answers False: there is nothing more to do now."""
        now = self._table().get(swarm_id)
        same = now is not None and now.body.get("reason_code") == why.code
        if now is not None and same and not desk and (now.status == "paused" or now.running()):
            return False
        with self._change(swarm_id) as kept:
            self._goes(kept)
            busy = bool(kept.running())
            if kept.status != "finishing" and not busy:
                kept.status = "paused"
            kept.body["reason"], kept.body["reason_code"] = why.text, why.code
            kept.place.pop("opens", None)
            if opens is not None:
                kept.place["opens"] = clock.iso(opens)
            if desk:
                kept.place["resting"] = True
        return False

    def _stands(self, swarm_id: str, held: str, rooms: Mapping[str, Room]) -> bool:
        """Nothing can start: a limit is used up, no computer has room, or it is the person's turn."""
        kept = self.get(swarm_id)
        if kept.running() or any(p["status"] == "judging" for p in kept.pieces):
            return False
        if held == "room":
            why = next((room.why for room in rooms.values() if room.why is not None), None)
            return self._pause(swarm_id, why or said("swarms.no_room"))
        if held:
            with self._change(swarm_id) as kept:
                self._goes(kept)
                row.finish(
                    kept, said(f"swarms.over.{held}", n=row.shown_limit(held, kept.body["limits"][held]))
                )
            self._wake[1].set()
            return False
        asks = any(p["status"] == "asking" for p in kept.pieces)
        if kept.status != "asking" and asks and row.due(kept) is None:
            with self._change(swarm_id) as kept:
                self._goes(kept)
                kept.status = "asking"
        return False

    def _begin(self, swarm_id: str, move: Move, rooms: Mapping[str, Room]) -> bool:
        """Writes the tries down with what is set aside for them, then sends them out."""
        orders: list[tuple[str, Order]] = []
        with self._change(swarm_id) as kept:
            self._goes(kept)
            state = self._state(kept, rooms)  # the desk or the person may have changed it since
            if kept.status == "finishing" or move not in next_moves(state).now:
                raise row.Moved
            piece = kept.piece(move.piece)
            assert piece is not None
            tests = row.tests_for(kept, piece)
            ways = kept.body["test_with"]
            own = plan.fitting(ways, [f for f in tests if is_test(f)]) if tests else None
            about = kept.about(piece["id"])
            about["round"] = about.get("round", 0) + 1
            for device in move.devices:
                try_id = clock.mint("swt_")
                told = {
                    "kind": piece["kind"],
                    "title": piece["title"],
                    "done_when": row.done_words(kept, piece),
                    "area": piece["area"],
                    "tests": tests,
                    "test_with": list(ways) if own is None else [own],
                    "remarks": about.get("remarks", []),
                    "minutes": self._number("run_max_minutes"),
                }
                if row.tidies(kept, piece):
                    told["writes_tests"] = False
                if about.get("mends"):
                    told["mends"] = True
                if device == HERE and len(move.devices) == 1 and (work := row.begun(kept, piece)):
                    told["begun"] = list(work)
                kept.held[try_id] = {
                    "device": device,
                    "base": kept.place["head"],
                    "share": state.share,
                    "round": about["round"],
                    "order": told,
                }
                one: SwarmTry = {
                    "id": try_id,
                    "agent": "codex",
                    "status": "starting",
                    "started": clock.now_iso(),
                }
                if device != HERE:
                    one["device"] = device
                piece["tries"].append(one)
                orders.append((device, row.order(kept, try_id)))
            piece["status"] = "working"
            kept.status = "working"
            row.tell_why(kept, None)
            kept.place.pop("opens", None)
        for device, order in orders:
            self._send(swarm_id, device, order)
        return True

    def _send(self, swarm_id: str, device: str, order: Order) -> None:
        self._began.setdefault(order.id, clock.awake_s())
        try:
            self._at(device).start(order, lambda tid, what: self.heard(swarm_id, tid, what))
        except ApiError as e:
            why = Said(e.reason, e.code) if e.code else said("swarms.try.no_start")
            self.heard(swarm_id, order.id, Outcome("failed", why=why), started=False)
            return
        except Exception as e:
            log.warning("a try was not started (%s)", type(e).__name__)
            self.heard(swarm_id, order.id, Outcome("failed", why=said("swarms.try.no_start")), started=False)
            return
        kept = self._table().get(swarm_id)
        found = kept.found(order.id) if kept is not None else None
        if found is None or found[1]["status"] == "stopped":  # stopped between the row and the start
            self._stop_try(device, order.id)

    def _ask_after(self, kept: Kept) -> None:
        """After a restart: what stands of the tries that were out. One nobody knows is lost; one that still
        works is listened to again."""
        self._way(kept).opened(kept)
        by_device: dict[str, dict[str, TryStatus | Outcome]] = {}
        for one in kept.running():
            device = kept.held[one["id"]]["device"]
            if device not in by_device:
                try:
                    by_device[device] = self._at(device).left(kept.space_id)
                except Exception as e:
                    log.warning("what a restart left was not told (%s)", type(e).__name__)
                    by_device[device] = {}
            left = by_device[device].get(one["id"])
            if left is None or (isinstance(left, str) and left not in ("starting", "working", "checking")):
                self.heard(kept.id, one["id"], Outcome("lost", why=said("swarms.try.restart")))
            elif isinstance(left, Outcome):
                self.heard(kept.id, one["id"], left)
            else:
                self._send(kept.id, device, row.order(kept, one["id"]))
        self._known.add(kept.id)

    def _overdue(self, kept: Kept) -> bool:
        """A try whose hands never say how it ended does not hold its place for ever."""
        lost = False
        slack = self._number("swarm_lost_minutes")
        for one in kept.running():
            facts, now = kept.held[one["id"]], clock.awake_s()
            most = (facts["order"]["minutes"] * OVERDUE + slack) * 60
            if now - self._began.setdefault(one["id"], now) > most:
                self.heard(kept.id, one["id"], Outcome("lost", why=said("swarms.try.silent")))
                self._stop_try(facts["device"], one["id"])
                lost = True
        return lost

    # --- what the hands say ---------------------------------------------------------------------------

    def heard(self, swarm_id: str, try_id: str, what: TryStatus | Outcome, *, started: bool = True) -> None:
        """From the hands' own threads: how a try stands, and once how it ended. An end is written down
        before anything is made of it, and a second one of the same try changes nothing."""
        if self._closing:  # its agents are ended by the closing: the next start asks after them
            return
        try:
            with self._change(swarm_id) as kept:
                row.hear(kept, try_id, what, started)
        except row.Moved:
            return
        except ApiError:  # the project was erased meanwhile
            return
        except Exception as e:  # the hands' thread is not ours to break
            log.warning("a try's end was not written down (%s)", type(e).__name__)
        self._nudge()

    # --- the desk -------------------------------------------------------------------------------------

    def settle_next(self) -> bool:
        """Judges one piece, checks one chapter, or hands over. True when it did something."""
        kept = self._live()
        if kept is None or self._closing or clock.awake_s() < self._not_before:
            return False
        stop = self._cut_of(kept.id)
        limits = CallLimits(cancel=stop)
        try:
            with call_limits(limits):
                did = self._settle(kept, stop)
            if kept.place.get("resting"):
                with self._change(kept.id) as now:
                    self._goes(now)
                    now.place.pop("resting", None)
                    if now.status == "paused":
                        now.status = "working"
                    row.tell_why(now, now.place.get("over"))
        except judge.Cut:
            return not self._closing
        except row.Moved:
            return True
        except judge.Unable as e:
            self._rest(kept.id, e.why)
            return False
        except EngineError as e:
            if stop.is_set():
                return not self._closing
            self._rest(kept.id, said("swarms.no_reader", why=e.reason))
            return False
        except ApiError as e:
            if self._table().get(kept.id) is not None:  # else it was erased meanwhile
                self._rest(kept.id, Said(e.reason, e.code) if e.code else said("swarms.git", why=e.reason))
            return False
        except GitError as e:
            log.warning("a swarm's desk could not go on (%s)", e)
            self._rest(kept.id, said("swarms.git", why=str(e)))
            return False
        if did:
            self._wake[0].set()
        return did

    def _rest(self, swarm_id: str, why: Said) -> None:
        self._not_before = clock.awake_s() + RETRY_S
        with contextlib.suppress(ApiError, row.Moved):
            self._pause(swarm_id, why, desk=True)

    def _settle(self, kept: Kept, stop: threading.Event) -> bool:
        way = self._way(kept)
        if kept.status == "finishing":
            return way.hand_over(kept, stop)
        judging = next((p for p in kept.pieces if p["status"] == "judging"), None)
        if judging is not None and way is self and self._ahead is not None:
            judging = self._looked_at(self._ahead, kept, stop)
            if judging is None or self._together(self._ahead, kept, judging, stop):
                return True
        if judging is not None:
            unread = any(row.to_judge(kept, t) for t in judging["tries"])  # a lost one was heard after all
            if kept.about(judging["id"]).get("think") and not unread:
                way.think_over(kept, judging)
            else:
                way.settle_piece(kept, judging, stop)
            return True
        if (due := row.due(kept)) is not None:
            way.settle_chapter(kept, due, stop)
            return True
        if all(p["status"] in ("joined", "dropped") for p in kept.pieces) and not kept.running():
            with self._change(kept.id) as now:
                self._goes(now)
                row.finish(now, None)
            return True
        if way is self and "ground" not in kept.place:
            self._look_first(kept, stop)
            return True
        return False

    def opened(self, kept: Kept) -> None:
        git, top = self._git(kept)
        with contextlib.suppress(GitError):
            self._ref(git, top, kept)

    def settle_piece(self, kept: Kept, piece: SwarmPiece, stop: threading.Event) -> None:
        sight = self._sight(kept, stop)
        tries = [t for t in piece["tries"] if row.to_judge(kept, t)]
        if self._ahead is None:
            seen = [self._look(kept, piece, one, sight) for one in tries]
        else:
            seen = [self._ahead.take(one["id"]) for one in tries]
            for at, one in enumerate(seen):  # what went in since may have taken a file it also changed
                if one.why is None and not all(row.nobodys(kept, piece["id"], f) for f in one.widen):
                    seen[at] = self._look(kept, piece, tries[at], sight)
        good = [one for one in seen if one.why is None]
        if len(good) > 1:
            ask = self.asking(kept)
            order = judge.rank(ask, kept.goal_words(), piece, [one.patch for one in good])
            good = [good[at] for at in order]
        for one in good:
            assert one.work is not None
            commit = self._joined(kept, piece, one, sight)
            if commit is not None:
                self._take_in(kept, piece, one, seen, commit, sight)
                return
        with self._change(kept.id) as now:
            row.goes_on(self._goes(now), kept, piece["id"])
            row.write_down(now, seen)
            row.went_wrong(now, piece["id"], seen)

    def _looked_at(self, looks: ahead.Ahead, kept: Kept, stop: threading.Event) -> SwarmPiece | None:
        """Has every try that came in looked at, several at once, and answers a piece whose looks are done, or
        that is to be thought over. None when all are still under way."""
        self._begin_looks(looks, kept.id, stop)
        due = [(p, [t["id"] for t in p["tries"] if row.to_judge(kept, t)]) for p in kept.pieces]
        done = [(p, ids) for p, ids in due if p["status"] == "judging" and looks.done(ids)]
        for piece, ids in done:  # one that did not pass is told so at once; what goes in takes minutes
            if all((seen := looks.seen(one)) is not None and seen.why is not None for one in ids):
                return piece  # with none left it is to be thought over
        if done:
            return done[0][0]
        looks.wait(LOOK_S)
        return None

    def _begin_looks(self, looks: ahead.Ahead, swarm_id: str, stop: threading.Event) -> None:
        with self._looking:
            kept = self.get(swarm_id)
            due = [p for p in kept.pieces if p["status"] == "judging"]
            tries = [(p, t) for p in due for t in p["tries"] if row.to_judge(kept, t)]
            looks.only([t["id"] for _, t in tries])
            sight = self._sight(kept, stop)
            for piece, one in tries:
                known = [piece, row.tests_for(kept, piece), row.asked_before(kept, piece, one["id"])]
                known.append(kept.about(piece["id"]))
                looks.begin(
                    one["id"],
                    json.dumps(known, sort_keys=True, default=str),
                    lambda piece=piece, one=one: self._look(kept, piece, one, sight),  # type: ignore[misc]
                )

    def _look_on(self, kept: Kept) -> None:
        """What came in while the desk is at something long is looked at meanwhile."""
        if self._ahead is None or self._way(kept) is not self or kept.place.get("resting"):
            return
        stop = self._cut_of(kept.id)
        with call_limits(CallLimits(cancel=stop)):
            self._begin_looks(self._ahead, kept.id, stop)

    def _together(self, looks: ahead.Ahead, kept: Kept, first: SwarmPiece, stop: threading.Event) -> bool:
        """Puts the builds that passed one on the other and tries them once, all in one copy. False when
        there are no two of them, or `first` did not pass: then it goes by itself. When they fail, half as
        many go together the next time, down to one, which is told what it broke."""
        head: str = kept.place["head"]
        chain: list[tuple[SwarmPiece, row.Seen, list[row.Seen], str]] = []
        most = self._most_together.get(kept.id, len(kept.pieces))
        sight, own = self._sight(kept, stop), list[str]()
        for piece in kept.pieces:
            if piece["status"] != "judging" or piece["kind"] != "build" or row.tidies(kept, piece):
                continue
            seen = [looks.seen(t["id"]) for t in piece["tries"] if row.to_judge(kept, t)]
            good = [one for one in seen if one is not None and one.why is None]
            if len(good) != 1 or None in seen:  # still read, or one of several has to be picked
                if piece["id"] == first["id"]:
                    return False
                continue
            one = good[0]
            unfound = row.writes_own(kept, piece) and one.way is None  # only the whole's checks ran its tests
            if (
                unfound
                or one.work is None
                or len(chain) == most
                or not all(row.nobodys(kept, piece["id"], f) for f in one.widen)
            ):
                continue
            message = row.message(kept, piece["title"])
            base = kept.held[one.id]["base"]
            commit = join.onto(sight.git, sight.top, head, one.work.commit, base, message)
            runs = [] if commit is None else self._own(sight, kept, piece, commit, one.work.files, one.way)
            if commit is None or isinstance(runs, Said):
                continue
            own += runs
            chain.append((piece, one, seen, commit))
            head = commit
        if len(chain) < 2:
            self._most_together.pop(kept.id, None)
            return False
        joined = [pid for pid, p in row.builders(kept).items() if p["status"] == "joined"]
        _, why = judge.passes(sight, head, plan.as_one(sight.ways, [*row.commands(kept, joined), *own]))
        if why is not None:
            self._most_together[kept.id] = len(chain) // 2
            return True
        for piece, one, seen, commit in chain:
            self._take_in(self.get(kept.id), piece, one, seen, commit, sight)
        return True

    def _look(self, kept: Kept, piece: SwarmPiece, one: SwarmTry, sight: judge.Sight) -> row.Seen:
        """What one try is worth, by the rules first and then by the other reader."""
        facts, seen = kept.held[one["id"]], row.Seen(one["id"])
        outcome = facts["outcome"]
        if not outcome.get("head"):
            seen.why = row.said_of(outcome) or said("swarms.try.nothing")
            if words := outcome.get("words"):
                seen.why = said("swarms.try.nothing_for", words=words)
            return seen
        mine = piece["id"] if piece["kind"] == "yardstick" else None
        others = {p["id"] for p in kept.pieces if p["kind"] == "yardstick" and p["id"] != mine}
        guarded = [f for pid, files in row.yardsticks(kept).items() if pid in others for f in files]
        message = row.message(kept, piece["title"])
        git, top = sight.git, sight.top
        work = judge.taken(git, top, facts["base"], outcome["head"], guarded, message)
        if isinstance(work, Said):
            seen.why = work
            return seen
        out = judge.outside(work.files, piece["area"])
        held = [f for f in out if not row.nobodys(kept, piece["id"], f)]
        if held := held or (out if len(out) > judge.BEYOND_MAX else []):
            seen.why = said("swarms.try.outside", files=row.some(held))
            return seen
        seen.work, seen.widen = work, tuple(out)
        around = {} if mine is None else {"around": judge.WHOLE}
        seen.patch = git.patch(top, facts["base"], work.commit, **around)
        if piece["kind"] == "yardstick":
            there = git.held(top, work.commit)
            run = [f for f in work.files if is_test(f) and f in there]
            if not run:
                seen.why = said("swarms.try.wrote_none")
            elif odd := next((f for f in run if not plan.runnable(f)), None):
                seen.why = said("swarms.try.name", path=odd)
            elif (way := plan.fitting(kept.body["test_with"], run)) is None:
                seen.why = said("swarms.try.other_tests")
            else:
                seen.checks, seen.why = judge.fails(sight, work.commit, plan.command(way, run))
        else:
            seen.checks, seen.why = self._pass(sight, kept, piece, work.commit, work.files)
            if row.writes_own(kept, piece):
                run = self._tests_in(sight, work.commit, work.files)
                seen.way = judge.found_by(sight.ways, run, seen.checks)
        if seen.why is None:
            built = row.built_after(kept, piece)
            found = judge.review(
                self.asking(kept),
                kept.goal_words(),
                piece,
                seen.patch,
                built,
                kept.about(piece["id"]).get("correcting", ""),
                row.asked_before(kept, piece, one["id"]),
                reading.named_at(sight.git, sight.top, kept.place["base"], kept.goal_words()),
                row.tests_for(kept, piece),
                own=row.writes_own(kept, piece) or row.tidies(kept, piece),
                last=kept.used()["tries"] >= kept.body["limits"]["tries_max"],
                beside=row.beside(kept, piece),
                mends=bool(kept.about(piece["id"]).get("mends")),
            )
            if isinstance(found, Said):
                seen.why = found
                return seen
            seen.review = found
            if found["verdict"] != "accept":
                seen.why = said(
                    "swarms.try.sent_back" if found["verdict"] == "again" else "swarms.try.unsure"
                )
        return seen

    @staticmethod
    def _tests_in(sight: judge.Sight, commit: str, files: Collection[str]) -> list[str]:
        there = sight.git.held(sight.top, commit)
        return [f for f in files if is_test(f) and f in there]

    def _own(
        self,
        sight: judge.Sight,
        kept: Kept,
        piece: SwarmPiece,
        commit: str,
        files: Collection[str],
        way: str | None = None,
    ) -> list[str] | Said:
        """How a build's own tests run: those another agent wrote, or those among the files it changed.
        `way`: the one that found them before."""
        if not row.writes_own(kept, piece):
            return row.commands(kept, row.own_yardsticks(kept, piece))
        run = self._tests_in(sight, commit, files)
        if not run and kept.about(piece["id"]).get("mends_of") == kept.place.get("tidied", ""):
            return row.commands(kept, None)  # what was wrong with the tidying may be nothing a test can hold
        if not run:
            return said("swarms.try.wrote_none")
        if odd := next((f for f in run if not plan.runnable(f)), None):
            return said("swarms.try.name", path=odd)
        way = way or plan.fitting(kept.body["test_with"], run)
        return said("swarms.try.other_tests") if way is None else [plan.command(way, run)]

    def _pass(
        self, sight: judge.Sight, kept: Kept, piece: SwarmPiece, commit: str, files: Collection[str]
    ) -> tuple[list[RunCheck], Said | None]:
        """A build's own tests, or for one that mends a chapter what its checks had found."""
        mends = kept.about(piece["id"]).get("mends")
        if row.tidies(kept, piece):  # it may have put two test files into one
            return judge.passes(sight, commit, row.commands(kept, None, sight.git.held(sight.top, commit)))
        own = row.commands(kept, None) if mends else self._own(sight, kept, piece, commit, files)
        if isinstance(own, Said):
            return [], own
        checks, why = judge.passes(sight, commit, own)
        if why is None and mends:
            more, why = sight.run(commit, mends)
            checks += more
            broke = next((c for c in more if self._breaks(kept, sight, c)), None) if why is None else None
            if broke is not None:
                anew = broke.get("anew")
                why = said("swarms.try.still_fails", tests=row.some(anew, 3)) if anew else None
                why = why or said("swarms.try.tests_fail", command=broke["command"])
        return checks, why

    def _joined(self, kept: Kept, piece: SwarmPiece, one: row.Seen, sight: judge.Sight) -> str | None:
        """The swarm's branch with a try's work, tried with everything that is in; None, and why on the try,
        when it does not go together. Nothing is moved yet."""
        assert one.work is not None
        head, base = kept.place["head"], kept.held[one.id]["base"]
        message = row.message(kept, piece["title"])
        commit = join.onto(sight.git, sight.top, head, one.work.commit, base, message)
        if commit is None:
            one.why = said("swarms.try.conflict")
            return None
        others = row.commands(kept, [pid for pid, p in row.builders(kept).items() if p["status"] == "joined"])
        if row.tidies(kept, piece) and head == base:  # its own look ran all of them on these very files
            return commit
        if piece["kind"] == "build":
            own = self._own(sight, kept, piece, commit, one.work.files, one.way)
            assert not isinstance(own, Said)  # its own look found them
            if head != base or set(others) - set(own):  # else its own tests ran on these very files
                found = one.way is not None or not row.writes_own(kept, piece)
                runs = plan.as_one(sight.ways, [*others, *own]) if found else [*others, *own]
                checks, why = judge.passes(sight, commit, runs)
            else:
                checks, why = [], None
        else:
            checks, why = judge.passes(sight, commit, others)
            if why is None and head != base:  # it has to fail where the work will start from
                run = [f for f in one.work.files if is_test(f)]
                way = plan.fitting(kept.body["test_with"], run)
                assert way is not None
                checks, why = judge.fails(sight, commit, plan.command(way, run))
        if why is None:
            return commit
        one.checks = [*(one.checks or []), *checks]
        one.why = said("swarms.try.together", why=why.code) if piece["kind"] == "build" else why
        return None

    def _take_in(
        self,
        kept: Kept,
        piece: SwarmPiece,
        one: row.Seen,
        seen: Sequence[row.Seen],
        commit: str,
        sight: judge.Sight,
    ) -> None:
        """One hand joins: the row says what is in, and the branch follows the row."""
        assert one.work is not None
        lines = None
        if kept.about(piece["id"]).get("correcting"):
            old = row.yardsticks(kept).get(piece["id"], [])
            lines = join.lines(sight.git, sight.top, kept.place["head"], commit, {*old, *one.work.files})
        there = sight.git.held(sight.top, commit)
        with self._change(kept.id) as now:
            mine = row.goes_on(self._goes(now), kept, piece["id"])
            row.write_down(now, seen)
            found = now.found(one.id)
            assert found is not None
            found[1]["joined"] = True
            mine["status"] = "joined"
            row.too_late(now, mine)
            about = now.about(mine["id"])
            about.pop("begun", None)
            about.pop("remarks", None)
            now.place["joins"].append(
                Join(
                    piece=mine["id"],
                    chapter=mine["chapter"],
                    before=now.place["head"],
                    commit=commit,
                    out=False,
                )
            )
            now.place["head"] = commit
            if one.widen:
                mine["area"] = [*mine["area"], *one.widen]
                row.decide(now, "widen", mine["id"], said("swarms.why.widen", files=row.some(one.widen)))
            if mine["kind"] == "yardstick":
                had = about.get("files", [])
                about["files"] = [f for f in dict.fromkeys([*had, *one.work.files]) if f in there]
                if (why := about.pop("correcting", None)) is not None:
                    row.decide(now, "yardstick", mine["id"], why, lines)
            elif row.tidies(now, mine):
                for p in now.pieces:
                    if p["kind"] == "build" and (had := now.about(p["id"]).get("files")):
                        now.about(p["id"])["files"] = [f for f in had if f in there]
                if one.review is not None and one.review.get("open"):
                    row.mend_work(now, mine, one.review["remarks"])
            elif row.writes_own(now, mine):
                about["files"] = [f for f in one.work.files if is_test(f) and f in there]
                if one.way is not None:
                    about["way"] = one.way
                if one.review is not None and one.review.get("open") and "mends_of" not in about:
                    row.mend_work(now, mine, one.review["remarks"])
            row.unchecked(now, mine["chapter"])
        self._ref(sight.git, sight.top, self.get(kept.id))

    def think_over(self, kept: Kept, piece: SwarmPiece) -> None:
        """A piece that failed as often as it may: she reads why, once, and changes the plan or asks."""
        engine = self._reads(kept.space_id)
        git, top = self._git(kept)
        files = [f for pid in row.own_yardsticks(kept, piece) for f in row.yardsticks(kept).get(pid, [])]
        there = git.held(top, kept.place["head"])
        texts = [
            f"{f}:\n{git.blob(top, there[f][1]).decode('utf-8', 'replace')}" for f in files if f in there
        ]
        found = replan.ask(self.asking(kept, engine), kept, piece, "\n\n".join(texts))
        with self._change(kept.id) as now:
            mine = row.goes_on(self._goes(now), kept, piece["id"])
            row.change_plan(now, mine, found, self._number("swarm_attempts_max"))

    # --- chapters -------------------------------------------------------------------------------------

    def settle_chapter(self, kept: Kept, chapter: str, stop: threading.Event, *, last: bool = False) -> None:
        """The project's whole checks on what a chapter comes to, with those before it and nothing after.
        What they find that was not so before the swarm gets a piece that mends it: who tidies, when they
        were run on everything, and one of its own after that."""
        sight = self._sight(kept, stop)
        if self._take_out(kept, sight):
            return
        git, top = sight.git, sight.top
        joins, chapters = kept.place["joins"], [c["id"] for c in kept.body["chapters"]]
        upto = chapters[: chapters.index(chapter) + 1]
        state = join.upto(git, top, kept.place["base"], joins, upto)
        result: dict[str, Any] = {"ok": False}
        broke: list[str] = []
        if state is not None:
            result = {"commit": state, "tree": git.tree(top, state)}
            known = next(
                (r for r in kept.place["checked"].values() if r.get("tree") == result["tree"] and "ok" in r),
                None,
            )
            if known is not None:
                result |= {"ok": known["ok"], "checks": known["checks"]}
            else:
                checks, broke = self._whole(kept, sight, state, upto)
                result |= {"ok": not broke, "checks": checks}
        names = [n for c in result.get("checks", []) if c["command"] in broke for n in self._names(c)]
        share = self._state(kept, {}).share
        with self._change(kept.id) as now:
            self._goes(now)
            if now.place["joins"] != joins:
                raise row.Moved
            whole = state is not None and git.tree(top, state) == git.tree(top, now.place["head"])
            goes_on = now.status != "finishing"
            over = whole and goes_on and not last
            all_in = all(p["status"] in ("joined", "dropped") for p in now.pieces)
            if over and all_in and self._tidies() and row.tidy(now, broke, names, share):
                if not broke:
                    now.place["checked"][chapter] = result
                return
            if broke and over and row.mend(now, chapter, broke, names):
                if all_in:
                    now.place["leans"] = [*now.place.get("leans", []), *broke]
                return
            now.place["checked"][chapter] = result

    def _tidies(self) -> bool:
        return self._need().usage.params.on("swarm_tidy")

    @staticmethod
    def _names(check: RunCheck) -> list[str]:
        return check.get("anew") or check.get("failed") or []

    @staticmethod
    def _broke(kept: Kept, check: RunCheck) -> bool:
        """Whether a check fails for what the swarm did. One that failed before counts for what is new."""
        if check["ok"]:
            return False
        before = kept.place.get("ground_failed", {}).get(check["command"])
        if check["command"] in kept.place.get("ground", ()):
            if new := anew(check.get("failed"), before):
                check["anew"] = new
            return bool(new)
        return True

    def _breaks(self, kept: Kept, sight: judge.Sight, check: RunCheck) -> bool:
        """`_broke`, and where that says yes, asked of the start as it is today: a test that goes by the date
        begins to fail by itself, and nobody in the swarm may mend what lies outside its files."""
        command = check["command"]
        if not self._broke(kept, check):
            return False
        (was, *_), unset = sight.run(kept.place["base"], [command])
        if unset is not None or was["ok"]:
            return True
        with self._change(kept.id) as now:
            failed = now.place.setdefault("ground_failed", {})
            failed[command] = [*dict.fromkeys([*(failed.get(command) or ()), *was.get("failed", ())])] or None
            now.place["ground"] = [*dict.fromkeys([*now.place.get("ground", ()), command])]
        check.pop("anew", None)
        return self._broke(now, check)

    def _settle_rest(self, kept: Kept, last: str, stop: threading.Event) -> None:
        """The chapters before the last, once that holds. What was tried on all of them is not run on each:
        its own tests are, and signing a chapter runs all checks on it before it goes in. A check that had to
        be mended on the whole is run on each, for a chapter may need the mend."""
        sight, named = self._sight(kept, stop), self._named(kept)
        git, top = sight.git, sight.top
        again = [c for c in named if c in kept.place.get("leans", ())]
        once = {*named} - {*again}
        held = [c for c in kept.place["checked"][last]["checks"] if c["command"] in once]
        chapters, found = [c["id"] for c in kept.body["chapters"]], {}
        for chapter in row.with_work(kept):
            if chapter in kept.place["checked"]:
                continue
            upto = chapters[: chapters.index(chapter) + 1]
            state = join.upto(git, top, kept.place["base"], kept.place["joins"], upto)
            result: dict[str, Any] = {"ok": False}
            if state is not None:
                checks, broke = self._whole(kept, sight, state, upto, again)
                with_all = [{**c, "whole": True} for c in held]
                result = {"commit": state, "tree": git.tree(top, state), "ok": not broke}
                result["checks"] = [*checks, *with_all]
            found[chapter] = result
        with self._change(kept.id) as now:
            self._goes(now)
            if now.place["joins"] != kept.place["joins"]:
                raise row.Moved
            now.place["checked"] |= found

    def _look_first(self, kept: Kept, stop: threading.Event) -> None:
        """The project's checks where the swarm begins, while its first agents work: one that is red there can
        say nothing of what they do, and the person hears it now and not at the end."""
        named = self._named(kept)
        before, unset = self._sight(kept, stop).run(kept.place["base"], named)
        red = [c["command"] for c in before if not c["ok"] and c["command"] in named] if unset is None else []
        with self._change(kept.id) as now:
            self._goes(now)
            now.place["ground"] = red
            now.place["ground_failed"] = {c["command"]: c.get("failed") for c in before if not c["ok"]}
            if red:
                now.body["red_before"] = red

    def _named(self, kept: Kept) -> list[str]:
        """The checks the roadmap names, or the project's own tests where it says so."""
        daemon = self._need()
        road = openwork.roadmap(daemon, kept.space_id)
        folder = openwork.folder_of(daemon, kept.space_id)
        return list(road["checks"]) or (own_tests(folder) if road.get("own_tests") and folder else [])

    def _whole(
        self,
        kept: Kept,
        sight: judge.Sight,
        state: str,
        chapters: Collection[str],
        named: list[str] | None = None,
    ) -> tuple[list[RunCheck], list[str]]:
        """What the tests of what is in, and the roadmap's checks, come to; and those that fail and did not
        before the swarm. `named`: only these of the roadmap's."""
        named = self._named(kept) if named is None else named
        built = [
            pid
            for pid, p in row.builders(kept).items()
            if p["status"] == "joined" and p["chapter"] in chapters
        ]
        checks, setup = sight.run(state, [*row.commands(kept, built), *named])
        if setup is not None:
            return checks, [checks[0]["command"]]
        checks = [c for c in checks if c["command"] in named or not judge.finds_none(c)]
        failed = [c for c in checks if not c["ok"]]
        for check in failed:
            if check["command"] in kept.place.get("ground", ()):
                check["already"] = not self._broke(kept, check)
        if ask := [c["command"] for c in failed if c["command"] in named and "already" not in c]:
            before, unset = sight.run(kept.place["base"], ask)
            for check in failed:
                was = next((b for b in before if b["command"] == check["command"]), None)
                if was is not None and unset is None and "already" not in check:
                    if new := anew(check.get("failed"), was.get("failed")):
                        check["anew"] = new
                    check["already"] = not was["ok"] and not new
        for check in failed:
            if not check.get("already") and self._holds_alone(kept, sight, state, check):
                was_red = bool(check.pop("anew", None))
                check["second"], check["already"] = True, was_red
                if not was_red:
                    check["ok"], check["tests"] = True, True
                    for told in ("already", "failed", "tail"):
                        check.pop(told, None)  # type: ignore[misc]
            elif not check.get("already") and check["command"] in kept.place.get("ground", ()):
                check["already"] = not self._breaks(kept, sight, check)
        return checks, [c["command"] for c in failed if not c["ok"] and not c.get("already")]

    def _holds_alone(self, kept: Kept, sight: judge.Sight, state: str, check: RunCheck) -> bool:
        """Whether the few tests that a check of the whole names as failed pass by themselves. It runs beside
        the agents, and a test that measures time, or waits for something, fails then for that."""
        names = self._names(check)
        files = judge.files_of(names, sight.git.held(sight.top, state)) if names else []
        way = plan.fitting(kept.body["test_with"], files) if files else None
        if way is None:
            return False
        (alone, *_), unset = sight.run(state, [plan.command(way, files)])
        return unset is None and alone["ok"] and alone.get("tests") is True

    def _take_out(self, kept: Kept, sight: judge.Sight) -> bool:
        """Tests whose work was dropped, or did not come in time, would fail for ever: they go again."""
        for pid, builder in row.builders(kept).items():
            tests = kept.piece(pid)
            if (
                builder["status"] != "dropped"
                or tests is None
                or not kept.about(pid).get("files")
                or kept.about(pid).get("out")
            ):
                continue
            head, message = kept.place["head"], row.message(kept, f"Without: {tests['title']}")
            commit = join.without(sight.git, sight.top, head, kept.place["joins"], pid, message)
            with self._change(kept.id) as now:
                self._goes(now)
                if now.place["head"] != head:
                    raise row.Moved
                about = now.about(pid)
                about["out"], about["files"] = True, []
                if commit is not None:
                    now.place["joins"].append(
                        Join(piece=pid, chapter=tests["chapter"], before=head, commit=commit, out=True)
                    )
                    now.place["head"] = commit
                row.unchecked(now, tests["chapter"])
            self._ref(sight.git, sight.top, self.get(kept.id))
            return True
        return False

    def hand_over(self, kept: Kept, stop: threading.Event) -> bool:
        """Lays what is joined out in chapters, each checked by itself, and files them as finished runs."""
        if self._take_out(kept, self._sight(kept, stop)):
            return True
        with_work = row.with_work(kept)
        if left_over := [c for c in with_work if c not in kept.place["checked"]]:
            if with_work[-1] in left_over:  # it holds all of them
                self.settle_chapter(kept, with_work[-1], stop, last=True)
            elif kept.place["checked"][with_work[-1]].get("ok"):
                self._settle_rest(kept, with_work[-1], stop)
            else:
                self.settle_chapter(kept, left_over[0], stop, last=True)
            return True
        git, top = self._git(kept)
        groups, left = row.laid_out(kept, git.tree(top, kept.place["base"]))
        if not groups:
            self._no_chapter(kept)
            return True
        if "handing" not in kept.place:  # the runs' names first, so a second go makes the same ones
            with self._change(kept.id) as now:
                self._goes(now)
                now.place["handing"] = [clock.mint("agrun_") for _ in groups]
            return True
        titles = {c["id"]: c["title"] for c in kept.body["chapters"]}
        states = [(g.commit, row.message(kept, " + ".join(titles[c] for c in g.chapters))) for g in groups]
        commits = join.chained(git, top, kept.place["base"], states)
        runs = self._runs(kept, groups, commits)

        @contextlib.contextmanager
        def writing() -> Iterator[None]:
            with self._change(kept.id) as now:
                if now.status != "finishing" or now.place.get("handing") != kept.place["handing"]:
                    raise row.Moved  # dropped while it was laid out
                for chapter in now.body["chapters"]:
                    mine = next(
                        (r for r, g in zip(runs, groups, strict=True) if chapter["id"] in g.chapters), None
                    )
                    if mine is not None:
                        chapter["run"] = mine.id
                why = row.said_of(now.place["over"] or {})
                if left:
                    names = [titles[c] for c in left]
                    more = said("swarms.over.part", names=names)
                    why = more if why is None else row.both(why, more)
                row.over(now, "handed_over", why)
                yield

        self._need().runs.hand_over(runs, writing)
        if not left:  # all of it is on the last chapter's branch
            with contextlib.suppress(GitError):
                git.drop_branch(top, kept.place["branch"], kept.place["head"])
        self._forget(kept.id)
        return True

    def _runs(self, kept: Kept, groups: Sequence[row.Group], commits: Sequence[str]) -> list[Run]:
        place, body = kept.place, kept.body
        data = self._need().data_dir
        assert data is not None
        work = data.resolve() / "spaces" / kept.space_id / "work"
        out: list[Run] = []
        base, on = place["base"], list(place["builds_on"])
        for run_id, group, commit in zip(place["handing"], groups, commits, strict=True):
            told = [c for c in body["chapters"] if c["id"] in group.chapters]
            title = cut(", ".join(c["title"] for c in told), openwork.TITLE_MAX)
            run_body: dict[str, Any] = {
                "goal": body["goal"],
                "title": title,
                "agent": "codex",
                "sandboxed": True,
                "branch": branch_name(title, run_id),
                "checks": group.checks,
                "summary": "\n".join(c["what"] for c in told if c["what"]),
                "committed": commit[:COMMIT_CHARS],
                "ended": clock.now_iso(),
                "swarm": kept.id,
            }
            if on:
                run_body["builds_on"] = list(on)
            if place["left_out"]:
                run_body["left_out"] = place["left_out"]
            if still := row.objections(kept, group.chapters):
                run_body["objections"] = still
            run_place = {
                "repo": place["repo"],
                "work": str(work / run_id),
                "base": base,
                "tip": place["tip"],
                "base_branch": place["base_branch"],
                "was": place["was"],
                "head": commit,
            }
            if any(c.get("whole") for c in group.checks):  # so its signature runs them on this one
                run_place["unchecked"] = "1"
            out.append(Run(run_id, kept.space_id, "review", body["signed"], None, run_body, run_place))
            base, on = commit, [run_id, *on]
        return out

    def _no_chapter(self, kept: Kept) -> None:
        """Nothing went in, or none of it passes: the goal is told, and the branch keeps what there is."""
        none = not row.with_work(kept)
        with self._change(kept.id) as now:
            self._goes(now)
            stopped = row.over_empty(now, said("swarms.over.none" if none else "swarms.over.broken"))
            self._goal(now, now.place["was"] if stopped else "failed")
        if none:
            git, top = self._git(kept)
            with contextlib.suppress(GitError):
                git.drop_branch(top, kept.place["branch"], kept.place["head"])
        self._forget(kept.id)
        openwork.announce(self._need(), kept.space_id)

    # --- ends from outside ----------------------------------------------------------------------------

    def _end(self, swarm_id: str, why: Said, *, hand_over: bool) -> None:
        drops = False
        with self._change(swarm_id) as kept:
            if kept.status not in OPEN or (hand_over and kept.status == "finishing"):
                return
            if kept.status in ("drafting", "to_sign"):
                if hand_over:
                    raise ApiError("bad_request", said("swarms.not_signed"))
                row.over(kept, "stopped", why)
                return
            for one in kept.running():
                row.ended(kept, one, "stopped", why)
            for p in kept.pieces:
                if p["status"] in ("working", "judging"):
                    p["status"] = "waiting"
                    row.too_late(kept, p)
            joins = kept.place["joins"]
            if hand_over and joins:
                row.finish(kept, why)
            else:
                drops = not joins or (not hand_over and why.code["code"] == "swarms.stopped")
                row.over(kept, "stopped", why)
                self._way(kept).let_go(kept)
        self._cut_off(swarm_id)
        if drops:
            self._way(kept).drop(kept)
        if kept.status == "stopped":
            self._forget(swarm_id)
            openwork.announce(self._need(), kept.space_id)
        self._not_before = 0.0
        self._nudge()

    def let_go(self, kept: Kept) -> None:
        self._goal(kept, kept.place["was"])

    def drop(self, kept: Kept) -> None:
        git, top = self._git(kept)
        with contextlib.suppress(GitError):
            git.drop_branch(top, kept.place["branch"], kept.place["head"])

    def _stop_try(self, device: str, try_id: str) -> None:
        try:
            self._at(device).stop(try_id)
        except Exception as e:
            log.warning("a try was not stopped (%s)", type(e).__name__)

    # --- the parts ------------------------------------------------------------------------------------

    @contextlib.contextmanager
    def _change(self, swarm_id: str) -> Iterator[Kept]:
        """A row read, changed and written in one go, with the time that passed since it was last. The agents
        whose try it ended are told afterwards."""
        with self._lock:
            with self._need().store.tx():
                kept = self.get(swarm_id)
                passed, at_work = self._passed(kept), kept.running()
                yield kept
                if passed:
                    kept.place["awake_s"] = kept.place.get("awake_s", 0.0) + passed
                self._table().save(kept)
            self._pace[swarm_id] = clock.awake_s()
        for one in at_work:
            if one["status"] == "stopped":
                self._stop_try(kept.held[one["id"]]["device"], one["id"])
        self._tell(kept.space_id)

    def _passed(self, kept: Kept) -> float:
        """The seconds awake since the row was last written, while agents or the desk worked. A swarm that
        waits for the person or for the plan uses none of its time, nor does the time before a restart."""
        now = clock.awake_s()
        last = self._pace.setdefault(kept.id, now)
        return max(0.0, now - last) if kept.status in ("working", "finishing") else 0.0

    def _goes(self, kept: Kept) -> Kept:
        """Asked in a change: the swarm still goes."""
        if self._closing or kept.status not in LIVE:
            raise row.Moved
        return kept

    def _cut_of(self, swarm_id: str) -> threading.Event:
        with self._lock:
            stop = self._cuts.setdefault(swarm_id, threading.Event())
            if self._closing:
                stop.set()
            return stop

    def _cut_off(self, swarm_id: str) -> None:
        """Ends what the desk does for a swarm now; what it does next is not ended by it."""
        with self._lock:
            if (old := self._cuts.pop(swarm_id, None)) is not None:
                old.set()

    def _forget(self, swarm_id: str) -> None:
        self._cut_off(swarm_id)
        self._pace.pop(swarm_id, None)
        self._known.discard(swarm_id)
        self._most_together.pop(swarm_id, None)

    def _live(self) -> Kept | None:
        return next(iter(self._table().standing()), None) if self._daemon is not None else None

    def asking(self, kept: Kept, engine: Engine | None = None) -> reading.Ask:
        """One call after another with no tools, its tokens counted into the swarm's."""
        engine = engine or self._reads(kept.space_id)

        def ask(messages: list[dict[str, Any]], tag: str) -> str:
            called = call_measured(self._need(), engine, kept.space_id, messages, "run", tag)
            self._spent(kept.id, called)
            return called.text

        return ask

    def _reads(self, space_id: str) -> Engine:
        """The engine that reads what the agents made. The scripted one reads nothing, so with it no real
        agent is let loose."""
        try:
            engine = engine_for(self._need(), space_id)
        except EngineError as e:
            raise judge.Unable(said("swarms.no_reader", why=e.reason)) from None
        if engine.simulated:
            raise judge.Unable(said("swarms.simulated"))
        return engine

    def _spent(self, swarm_id: str, called: Called) -> None:
        tokens = (called.input_tokens or 0) + (called.output_tokens or 0)
        if tokens:
            with contextlib.suppress(ApiError), self._change(swarm_id) as kept:
                kept.place["own_tokens"] = int(kept.place.get("own_tokens", 0)) + tokens

    def _sight(self, kept: Kept, stop: threading.Event) -> judge.Sight:
        git, top = self._git(kept)
        plain = judge.Sight(git, top, self._hands().bench, kept.space_id, stop, kept.body["test_with"])

        def whole(commit: str) -> tuple[list[RunCheck], list[str]]:
            with self._one_whole:  # they are heavy, and several tries are looked at at once
                return self._whole(kept, plain, commit, ())

        return replace(plain, whole=whole)

    def _git(self, kept: Kept) -> tuple[Git, Path]:
        return self._need().runs.git(), Path(kept.place["repo"])

    @staticmethod
    def _ref(git: Git, top: Path, kept: Kept) -> None:
        """The swarm's branch where the row says: written after the row, and again after a restart."""
        git.move_branch(top, kept.place["branch"], kept.place["head"])

    def _goal(self, kept: Kept, status: str) -> None:
        with contextlib.suppress(ApiError):  # the goal was taken off the roadmap meanwhile
            openwork.move_goal(
                self._need(), kept.space_id, str(kept.body["goal"]), cast("GoalStatus", status)
            )

    def _tell(self, space_id: str) -> None:
        self._need().events.publish({"type": "space_changed", "space_id": space_id})

    def _number(self, name: str) -> int:
        return int(self._need().usage.params.number(name))

    def _hands(self) -> Tools:
        if self._tools is None:
            self._tools = hands_of(self._need())
        return self._tools

    def _at(self, device: str) -> Hands:
        tools = self._hands()
        return tools.here if device == HERE else tools.away(device)

    def _need(self) -> Daemon:
        if self._daemon is None:
            raise ApiError("bad_request", "swarms are not available here")
        return self._daemon

    def _table(self) -> SwarmTable:
        return SwarmTable(self._need().store)

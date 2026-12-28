"""A paired computer as the hands of a swarm (docs/concepts/swarms, "Another computer"; ADR NEXT-sw-b).

`AwayHands` gives one try to one computer: it sends the order with the commits that computer lacks, asks where
it stands until it ends, and brings what came of it into the person's repository, looked at first
(`bundle.Beside.take`): one commit on the order's base, and nothing else.

**Not reached is not refused.** A computer that does not answer may be working: it is asked again, and the
same order is sent again only when it says that it knows of none. Silent for `swarm_lost_minutes`, the try is
`lost`; it is asked for `LATE_H` more, and a result that comes then is told as well. A computer that answers
no ends the try at once, with its reason.

What was given is kept in `swarm_jobs`, so a try outlives a restart of either side: `left` says where each
stands, and the same order given to `start` again is followed again, not sent twice."""

from __future__ import annotations

import json
import logging
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast, get_args
from urllib.parse import quote

from athena import clock
from athena.codes import REGISTRY, Said, english, said, slots
from athena.contracts import Phrase, RunCheck, RunUsed, TryStatus, WorkOrder
from athena.errors import ApiError
from athena.peer.client import TOO_LARGE, CallResult, call, fetch_file, send_file
from athena.runs.git import GitError, delete_tree
from athena.swarm.bundle import SHA, BadBundle, Parcels
from athena.swarm.hands import Heard, Order, Outcome, Room
from athena.swarm.helping import REMARKS_MAX, TEXT_MAX, TITLE_MAX
from athena.swarm.jobs import GIVEN, JobRow, Jobs

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: How often a working computer is asked, and how often one that was given up.
POLL_S, LATE_POLL_S = 3.0, 60.0
#: How long a computer given up is still asked, as long as it keeps an answer.
LATE_H = 24
#: How long the other computer may take to open what it was sent before it answers.
OPENED_S = 900.0
#: How often a result that arrived damaged or not whole is fetched again.
FETCHES = 3
#: How often one order is sent, when the other computer took it and then knew of none.
SENDS = 3
#: The most of what the other computer says that is read: commits it has, checks, and a check's last lines.
HAS_MAX, CHECKS_MAX, TAIL_MAX, WORDS_MAX = 200, 50, 8000, 300
#: How long a closing Athena waits for what it follows.
CLOSE_S = 10.0
PATH = "/peer/work"
NO_KEY = "no key"
#: Where a project keeps what travels, inside Athena's folder for it.
FOLDER = "away"

_ENDED = frozenset({"passed", "failed", "stopped", "lost"})


@dataclass
class _Followed:
    """One order given away, followed on a thread of its own."""

    row: JobRow
    heard: Heard
    name: str  # the other computer's
    halt: threading.Event = field(default_factory=threading.Event)  # stopped here
    wake: threading.Event = field(
        default_factory=threading.Event
    )  # something to look at before the next beat
    lost: bool = False  # told so already
    thread: threading.Thread | None = None


class Away:
    """What this computer follows on others, for as long as it runs."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.followed: dict[tuple[str, str], _Followed] = {}
        self.closing = threading.Event()

    def shutdown(self) -> None:
        """Lets every thread go; what they followed is kept and goes on over there."""
        self.closing.set()
        with self.lock:
            found = list(self.followed.values())
        for one in found:
            one.wake.set()
        ends = time.monotonic() + CLOSE_S  # for all of them together
        for one in found:
            if one.thread is not None:
                one.thread.join(max(0.0, ends - time.monotonic()))


class AwayHands:
    def __init__(self, daemon: Daemon, peer_id: str) -> None:
        self._daemon, self._peer = daemon, peer_id

    # --- the hands ------------------------------------------------------------------------------------

    def room(self, space_id: str) -> Room:
        try:
            offer = self._offer(self._repository(space_id))
        except ApiError as e:
            return Room(0, Said(e.reason, e.code) if e.code is not None else said("helping.broke"))
        return Room(offer["free"], offer["why"] if not offer["free"] else None)

    def start(self, order: Order, heard: Heard) -> None:
        away, key = self._daemon.away, (self._peer, order.id)
        jobs = Jobs(self._daemon.store)
        with away.lock:
            if (going := away.followed.get(key)) is not None:
                going.heard = heard  # the same order again: only who hears of it is new
                return
        if (row := jobs.get(GIVEN + self._peer, order.id)) is not None:
            self._follow(row, heard)
            return
        offer = self._offer(self._git().first_commit(order.repo))
        if not offer["free"]:
            raise ApiError("space_busy", offer["why"] or said("helping.busy"))
        wire: WorkOrder = {
            "job": order.id,
            "repo": offer["repo"],
            "base": order.base,
            "kind": order.kind,
            "title": _cut(order.title, TITLE_MAX),
            "done_when": _cut(order.done_when, TEXT_MAX),
            "area": list(order.area),
            "tests": list(order.tests),
            "remarks": [_cut(one, TEXT_MAX) for one in order.remarks[:REMARKS_MAX]],
            "minutes": order.minutes,
        }
        row = JobRow(
            order.id,
            GIVEN + self._peer,
            order.space_id,
            "starting",
            clock.now_iso(),
            {"order": wire},
            {"repo": str(order.repo), "has": offer["has"]},
        )
        self._folder(order.space_id, order.id)  # ApiError without a data folder
        jobs.insert(row)
        self._follow(row, heard)

    def stop(self, order_id: str) -> None:
        with self._daemon.away.lock:
            going = self._daemon.away.followed.get((self._peer, order_id))
        if going is not None:
            going.halt.set()
            going.wake.set()

    def left(self, space_id: str) -> dict[str, TryStatus | Outcome]:
        rows = Jobs(self._daemon.store).of_peer(GIVEN + self._peer, space_id)
        return {
            row.job: _outcome(row.body["outcome"]) if "outcome" in row.body else cast("TryStatus", row.status)
            for row in rows
        }

    # --- what the other computer offers ---------------------------------------------------------------

    def _reach(self) -> tuple[str, str]:
        """Where the other computer listens and the token it gave this one."""
        host = self._daemon.peers
        url = host.keys.url(self._peer) if host is not None else None
        token = host.keys.token(self._peer) if host is not None else None
        if url is None or token is None:
            raise ApiError("unknown_ref", said("helping.no_key", device=self._name()))
        return url, token

    def _name(self) -> str:
        row = self._daemon.peers.registry.get(self._peer) if self._daemon.peers is not None else None
        return row.name if row is not None else self._peer

    def _repository(self, space_id: str) -> str | None:
        _, top = self._daemon.runs.folder(space_id)
        return self._git().first_commit(top)

    def _offer(self, repo: str | None) -> dict[str, Any]:
        """The other computer's offer for the repository that began with `repo`, asked for now. Raises
        ApiError when it was not reached (502), when it refuses, and when it offers none."""
        if self._daemon.settings.local_only():
            raise ApiError("bad_request", said("runs.local_only"))
        url, token = self._reach()
        name = self._name()
        answer = call(url, "GET", PATH, token=token)
        if not answer.reached:
            raise ApiError("bad_request", said("helping.not_reached", device=name), 502)
        if answer.status != 200:
            raise ApiError("bad_request", _refusal(name, answer), answer.status)
        offers = answer.body.get("offers")
        for one in offers if isinstance(offers, list) else ():
            if not isinstance(one, dict) or repo is None or one.get("repo") != repo:
                continue
            free, has = one.get("free"), one.get("has")
            known = (
                [sha for sha in has if isinstance(sha, str) and SHA.fullmatch(sha)]
                if isinstance(has, list)
                else []
            )
            whole = isinstance(free, int) and not isinstance(free, bool) and free > 0
            why = _said_there(name, answer.body)
            return {"repo": repo, "free": free if whole else 0, "why": why, "has": known[:HAS_MAX]}
        raise ApiError("bad_request", said("helping.not_agreed_there", device=name), 409)

    # --- following one --------------------------------------------------------------------------------

    def _follow(self, row: JobRow, heard: Heard) -> None:
        away = self._daemon.away
        one = _Followed(row, heard, self._name(), lost=row.body.get("lost", False))
        one.thread = threading.Thread(target=self._work, args=(one,), name="swarm-away", daemon=True)
        with away.lock:
            if away.closing.is_set():
                raise ApiError("space_busy", said("runs.closing"))
            if (going := away.followed.get((self._peer, row.job))) is not None:
                going.heard = heard
                return
            away.followed[self._peer, row.job] = one
        one.thread.start()

    def _work(self, one: _Followed) -> None:
        try:
            if "outcome" in one.row.body and one.row.body["outcome"]["status"] != "lost":
                self._say(one, _outcome(one.row.body["outcome"]))
                return
            self._until_it_ends(one)
        except Exception as e:
            if self._daemon.away.closing.is_set():
                return  # the store goes first; the next start follows it on
            log.warning("a paired computer could not be followed (%s)", type(e).__name__)
            self._tell(one, Outcome("failed", why=said("helping.broke")))
        finally:
            delete_tree(self._folder(one.row.space_id, one.row.job))
            with self._daemon.away.lock:
                self._daemon.away.followed.pop((self._peer, one.row.job), None)

    def _until_it_ends(self, one: _Followed) -> None:
        """Asks until there is an end to tell. `quiet`: since when nothing was heard, by the time this
        computer was awake."""
        quiet = given_up = clock.awake_s()
        sent, sends, damaged = bool(one.row.body.get("sent")), 0, 0
        while not self._daemon.away.closing.is_set():
            if one.halt.is_set():
                self._stop_there(one)
                return
            if not self._there(one.row):
                self._ask(one.row, "POST", "/stop")
                return
            answer = self._ask(one.row, "GET", "") if sent or one.lost else self._send(one)
            if answer.reached and answer.status < 500:
                quiet = clock.awake_s()
            if answer.status == 200:
                if not sent:
                    sent, sends = True, sends + 1
                    one.row.body["sent"] = True
                    Jobs(self._daemon.store).save(one.row)
                state = _state(answer.body, one.row.job)
                if state is None:
                    self._tell(one, Outcome("failed", why=said("helping.unclear_there", device=one.name)))
                    return
                if state["status"] in _ENDED:
                    came = self._came(one, state, damaged)
                    if came is not None:
                        self._tell(one, came)
                        self._ask(one.row, "POST", "/stop")  # it is here: nothing need be kept there
                        return
                    damaged += 1
                elif state["status"] != one.row.status and not one.lost:
                    one.row.status = state["status"]
                    Jobs(self._daemon.store).save(one.row)
                    self._say(one, state["status"])
            elif answer.reached and answer.status == 404 and answer.body.get("error") == "no_job":
                if one.lost or one.row.status != "starting" or sends >= SENDS:
                    self._tell(one, Outcome("lost", why=said("helping.gone_there", device=one.name)))
                    return
                sent = False  # it never had it, or not whole: sent again
            elif answer.reached and (answer.status < 500 or answer.body.get("error") == "broke"):
                refused = _refusal(one.name, answer)
                ended = answer.status in (401, 403) and sent  # it works for this one no longer
                self._tell(one, Outcome("stopped" if ended else "failed", why=refused))
                return
            silent = clock.awake_s() - quiet
            if not one.lost and silent >= self._lost_s():
                minutes = max(1, round(silent / 60))
                self._tell(one, Outcome("lost", why=said("helping.silent", device=one.name, n=minutes)))
                one.lost, given_up = True, clock.awake_s()
            if one.lost and clock.awake_s() - given_up > LATE_H * 3600:
                return
            one.wake.wait(LATE_POLL_S if one.lost else POLL_S)

    def _lost_s(self) -> float:
        return self._daemon.usage.params.number("swarm_lost_minutes") * 60

    def _there(self, row: JobRow) -> bool:
        """Whether the project the work is for still is."""
        return self._daemon.spaces.exists(row.space_id)

    def _tell(self, one: _Followed, came: Outcome) -> None:
        """Keeps an outcome, then says it. A second `lost` says nothing new."""
        if one.lost and came.status == "lost":
            return
        one.row.status = came.status
        one.row.body["outcome"] = _kept(came)
        if came.status == "lost":
            one.row.body["lost"] = True
        Jobs(self._daemon.store).save(one.row)
        self._say(one, came)

    @staticmethod
    def _say(one: _Followed, came: TryStatus | Outcome) -> None:
        try:
            one.heard(one.row.job, came)
        except Exception as e:  # who hears it has its own troubles; what was said is kept
            log.warning("what a paired computer came to was not heard (%s)", type(e).__name__)

    def _stop_there(self, one: _Followed) -> None:
        """Ends it: said here at once, and there as soon as it hears."""
        if not one.lost:
            self._tell(one, Outcome("stopped", why=said("helping.stopped")))
        ends = clock.awake_s() + LATE_H * 3600
        while not self._daemon.away.closing.is_set() and clock.awake_s() < ends:
            if self._ask(one.row, "POST", "/stop").reached:
                return
            self._daemon.away.closing.wait(LATE_POLL_S)

    # --- one call -------------------------------------------------------------------------------------

    def _ask(self, row: JobRow, method: str, tail: str) -> CallResult:
        try:
            url, token = self._reach()
        except ApiError:  # removed here: the other one is not asked any more
            return CallResult(401, {}, NO_KEY)
        return call(url, method, f"{PATH}/{quote(row.job, safe='')}{tail}", token=token)

    def _send(self, one: _Followed) -> CallResult:
        """The order and the commits the other computer lacks. An answer that does not come leaves open
        whether it has them: it is asked before they are sent again."""
        row = one.row
        known = self._ask(row, "GET", "")
        if known.status != 404 or known.body.get("error") != "no_job":
            return known
        folder = self._folder(row.space_id, row.job)
        bundle: Path | None = folder / "order.bundle"
        assert bundle is not None
        if not bundle.is_file():
            git = self._git()
            beside = git.beside(Path(row.place["repo"]), folder / "beside")
            try:
                if not beside.make(bundle, row.job, row.body["order"]["base"], row.place["has"]):
                    bundle = None  # it has every commit
            finally:
                beside.close()
        try:
            url, token = self._reach()
        except ApiError:
            return CallResult(401, {}, NO_KEY)
        head = json.dumps(row.body["order"], ensure_ascii=False).encode("utf-8") + b"\n"

        def halted() -> bool:
            return one.halt.is_set() or self._daemon.away.closing.is_set()

        return send_file(url, PATH, head, bundle, token=token, answer_s=OPENED_S, given_up=halted)

    def _came(self, one: _Followed, state: dict[str, Any], damaged: int) -> Outcome | None:
        """What an ended job came to, its commit in the person's repository. None when the result is to be
        fetched again."""
        head: str | None = state.get("head")
        why = _said_there(one.name, state) if "reason" in state else None
        came = Outcome(state["status"], None, state.get("used"), tuple(state.get("checks", ())), why=why)
        if head is None:
            return came
        folder = self._folder(one.row.space_id, one.row.job)
        folder.mkdir(parents=True, exist_ok=True)
        try:
            url, token = self._reach()
        except ApiError as e:
            return Outcome(
                "failed", why=Said(e.reason, e.code) if e.code is not None else said("helping.broke")
            )
        cap = int(self._daemon.usage.params.number("swarm_bundle_mb"))
        to = folder / "result.bundle"
        path = f"{PATH}/{quote(one.row.job, safe='')}/result"
        got = fetch_file(url, path, to, token=token, cap=cap * 1024 * 1024)
        if not got.reached:
            return None if damaged < FETCHES else self._unfetched(one, came)
        if got.failure == TOO_LARGE:
            return self._unfetched(one, came, said("helping.too_large", mb=cap))
        if got.failure:
            return None if damaged < FETCHES else self._unfetched(one, came)
        try:
            beside = self._git().beside(Path(one.row.place["repo"]), folder / "beside")
            try:
                beside.take(to, one.row.job, head, onto=one.row.body["order"]["base"])
            finally:
                beside.close()
        except BadBundle as e:
            if e.why.code["code"] == "helping.damaged" and damaged + 1 < FETCHES:
                return None  # it may have been the way here
            return self._unfetched(one, came, e.why)
        except (GitError, OSError) as e:
            log.warning("a result could not be opened (%s)", type(e).__name__)
            return self._unfetched(one, came)
        return Outcome(came.status, head, came.used, came.checks, why=came.why)

    @staticmethod
    def _unfetched(one: _Followed, came: Outcome, why: Said | None = None) -> Outcome:
        """It worked there, and what it made is not here."""
        no = why or said("helping.not_fetched_here", device=one.name)
        return Outcome("failed", None, came.used, came.checks, why=no)

    # --- small things ---------------------------------------------------------------------------------

    def _git(self) -> Parcels:
        return Parcels((self._daemon.data_dir or Path.home()).resolve() / "no-hooks")

    def _folder(self, space_id: str, job: str) -> Path:
        data = self._daemon.data_dir
        if data is None:
            raise ApiError("bad_request", said("runs.no_folder"))
        return data.resolve() / "spaces" / space_id / FOLDER / job


def _cut(words: str, most: int) -> str:
    """An order's words as the other computer takes them."""
    return words.replace("\x00", "")[:most]


# --- what the other computer says, read as another computer's words --------------------------------------


def _phrase(raw: object) -> Said | None:
    """A phrase of Athena's own the other computer sent; None for one this Athena does not know."""
    if not isinstance(raw, dict) or not isinstance(raw.get("code"), str) or raw["code"] not in REGISTRY:
        return None
    values = raw.get("values")
    if not isinstance(values, dict) or set(values) != slots(REGISTRY[raw["code"]]):
        return None
    kept: dict[str, Any] = {}
    for name, value in values.items():
        if isinstance(value, str):
            kept[name] = " ".join(value.split())[:WORDS_MAX]
        elif isinstance(value, int | float) and not isinstance(value, bool):
            kept[name] = value
        elif isinstance(value, list) and all(isinstance(v, str) for v in value):
            kept[name] = [" ".join(v.split())[:WORDS_MAX] for v in value[:CHECKS_MAX]]
        else:
            return None
    phrase: Phrase = {"code": raw["code"], "values": kept}
    return Said(english(phrase), phrase)


def _said_there(name: str, body: dict[str, Any]) -> Said:
    """Why, as the other computer said it."""
    return _phrase(body.get("reason_code")) or said("helping.unclear_there", device=name)


def _refusal(name: str, answer: CallResult) -> Said:
    word = answer.body.get("error")
    if answer.failure == NO_KEY:
        return said("helping.no_key", device=name)
    if answer.status == 401:
        return said("helping.not_known_there", device=name)
    if word == "grant_missing" or answer.status == 403:
        return said("helping.not_allowed_there", device=name)
    if word == "not_agreed" or answer.status == 404:  # an Athena from before this has no such route
        return said("helping.not_agreed_there", device=name)
    why = _phrase(answer.body.get("reason_code"))
    if why is None:
        return said("helping.unclear_there", device=name)
    return said("helping.refused_there", device=name, why=why.code)


def _count(value: object) -> int:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else 0


def _state(raw: dict[str, Any], job: str) -> dict[str, Any] | None:
    """A `WorkState` as it came, with only what one holds; None when it is none."""
    if raw.get("job") != job or raw.get("status") not in get_args(TryStatus):
        return None
    out: dict[str, Any] = {"status": raw["status"]}
    if (head := raw.get("head")) is not None:
        if not isinstance(head, str) or not SHA.fullmatch(head):
            return None
        out["head"] = head
    if isinstance(used := raw.get("used"), dict):
        spent: RunUsed = {
            "input_tokens": _count(used.get("input_tokens")),
            "output_tokens": _count(used.get("output_tokens")),
        }
        cost = used.get("cost_usd")
        if isinstance(cost, int | float) and not isinstance(cost, bool) and 0 <= cost < 1e6:
            spent["cost_usd"] = float(cost)
        out["used"] = spent
    if isinstance(checks := raw.get("checks"), list):
        out["checks"] = [c for c in map(_check, checks[:CHECKS_MAX]) if c is not None]
    if "reason" in raw or "reason_code" in raw:
        out["reason"], out["reason_code"] = raw.get("reason"), raw.get("reason_code")
    return out


def _check(raw: object) -> RunCheck | None:
    if (
        not isinstance(raw, dict)
        or not isinstance(raw.get("command"), str)
        or not isinstance(raw.get("ok"), bool)
    ):
        return None
    out: RunCheck = {"command": raw["command"][:WORDS_MAX], "ok": raw["ok"]}
    if isinstance(tail := raw.get("tail"), str):
        out["tail"] = tail[-TAIL_MAX:]
    if isinstance(already := raw.get("already"), bool):
        out["already"] = already
    if isinstance(tests := raw.get("tests"), bool):
        out["tests"] = tests
    return out


# --- an outcome in a row --------------------------------------------------------------------------------


def _kept(came: Outcome) -> dict[str, Any]:
    out: dict[str, Any] = {"status": came.status, "checks": list(came.checks)}
    if came.head is not None:
        out["head"] = came.head
    if came.used is not None:
        out["used"] = came.used
    if came.why is not None:
        out["why"] = came.why.code
    return out


def _outcome(kept: dict[str, Any]) -> Outcome:
    why = kept.get("why")
    return Outcome(
        kept["status"],
        kept.get("head"),
        kept.get("used"),
        tuple(kept["checks"]),
        why=Said(english(why), why) if why is not None else None,
    )

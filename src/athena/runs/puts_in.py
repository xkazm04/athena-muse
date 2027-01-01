"""Finished work goes in by the person's standing word (ADR 0213).

The word is given and taken back by the window's own route, or by an app the person signed for that
(`links.projects`, ADR 0231): `give`, `take_back`, for one branch and, with `push`, one address. While it
stands, a run that ends in `review` is looked at: `_rules` says what has to
hold, and what holds goes the way a signature takes it (`Gate.resolve` with the word, `Runs.merge`), every
check of it kept. What does not hold waits for the person, with the reason on the run (`waits`).

With `push` the branch at that address is the first truth: the folder is moved forward to it before anything
else, the merge is made as a commit no branch points to, that one commit is sent, never by force, and the
folder follows once it is there. `place["sent"]` is written before the sending and goes when the piece stands
here, so whatever ends in between is found again and asked about there: nothing is sent twice.

A piece the second reader holds something against keeps all that builds on it waiting. Once a later one mended
it, the pieces are read and go in as one (`_whole`, `runs.whole`, ADR 0236).

`look` does all of it in one pass; `kick` lets it happen on a thread of its own, one at a time."""

from __future__ import annotations

import json
import logging
import re
import threading
from collections.abc import Callable, Iterable
from datetime import datetime, timedelta
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING, Any

from athena import clock
from athena.codes import Said, day, said
from athena.contracts import Card, PutsIn, PutsInView, RunCheck
from athena.engine import EngineError
from athena.engine.cli import CallLimits, call_limits
from athena.errors import ApiError
from athena.openwork import store as openwork
from athena.openwork import versions
from athena.openwork.reader import holds_secret
from athena.receipts import note as note_receipt
from athena.runs import line, mending, reading, whole
from athena.runs.git import Git, GitError, NotThere, Remote
from athena.runs.packages import OWN_STEPS
from athena.runs.store import Run

if TYPE_CHECKING:
    from athena.runs.service import Runs

log = logging.getLogger(__name__)

#: How long asking the other side, or sending to it, may take. Sending holds up what else needs the folder.
FETCH_S, PUSH_S = 60.0, 120.0
#: The same before a run begins: it goes on from what is here when no answer comes.
BEGIN_FETCH_S = 20.0
#: After each try that only time can help, minutes until the next; the last of them from then on.
PAUSES_MIN = (1, 2, 5, 15, 30, 60)
#: How often in one try the branch may have moved on meanwhile.
TRIES = 3
#: How often a try that runs setup and the checks for nothing is made before the piece waits for the person.
COSTLY_TRIES = 3
#: How much may be sent unasked: past it, it is not looked through for keys, so it is not sent (bytes, as git
#: keeps them).
LARGE = 40_000_000
#: How many files a reason names.
_FILES = 5

#: What only passes with time, or with something the person does beside this.
_PASSES = frozenset(
    {
        "openwork.versions.stuck",
        "runs.merge_branch",
        "runs.merge_busy",
        "runs.merge_dirty",
        "runs.merge_in_way",
        "runs.merge_in_way_keep",
        "runs.merge_moved",
        "runs.merge_no_folder",
        "runs.merge_order",
        "runs.merge_order_checking",
        "runs.merged_stopped",
        "runs.not_agreed_since",
        "runs.waits_ahead",
        "runs.waits_away",
        "runs.waits_missing",
        "runs.waits_moving",
        "runs.waits_offline",
        "runs.waits_sent",
        "runs.waits_sign_in",
        "runs.waits_taken_back",
        "runs.waits_unsure",
        "runs.waits_unwritten",
        "runs.word_remote",
    }
)
#: The same, but each try costs minutes of work.
_COSTLY = frozenset({"runs.merged_broke", "runs.merged_setup", "runs.merged_too_long", "runs.merged_unknown"})
#: What she builds again on the version as it is by now, once for a goal.
_AGAIN = frozenset({"runs.merge_conflict", "runs.merged_check"})

#: What runs by itself: on GitHub or another place code is sent to, at a git command, or when a program opens
#: the folder. A folder counts wherever it stands, a file by its name.
_BY_ITSELF = frozenset(
    {".github", ".gitlab", ".circleci", ".buildkite", ".githooks", ".husky", ".lefthook", ".claude"}
    | {".codex", ".mcp.json", ".gitlab-ci.yml", "azure-pipelines.yml", "jenkinsfile", ".travis.yml"}
    | {"lefthook.yml", "lefthook.yaml", ".lefthook.yml", ".lefthook.yaml", ".pre-commit-config.yaml"}
    | {".pnpmfile.cjs", ".pnpmfile.mjs", ".yarnrc.yml", ".npmrc", ".envrc", ".cursor", ".devcontainer"}
)
_BY_ITSELF_AT = (".vscode/tasks.json",)
#: Where an older husky and its like keep what runs at a git command.
_HOOKS_IN_PACKAGE = ("husky", "simple-git-hooks", "pre-commit")

#: Kinds of file whose lines are a program's or prose, where a word like "token" is no key.
_CODE = frozenset(
    {".py", ".pyi", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts", ".vue", ".svelte", ".rs"}
    | {".go", ".java", ".kt", ".cs", ".c", ".h", ".cc", ".cpp", ".hpp", ".swift", ".rb", ".php", ".lua"}
    | {".dart", ".gd", ".glsl", ".html", ".css", ".scss", ".md", ".mdx", ".sql", ".sh", ".ps1"}
)


class PutsInHost:
    def __init__(self, runs: Runs) -> None:
        self._runs = runs
        self._lock = threading.Lock()  # guards the thread, and what is tried now
        self._thread: threading.Thread | None = None
        self._wanted = False
        self._now: tuple[str, str, str] | None = None  # the run, card and project tried now
        self._left: str | None = None  # why the try is to end: "person", "stopped" or "taken"
        self._ends = threading.Event()  # set with `_left`, and when the app closes: a reading ends at once
        self._last: dict[str, Said] = {}  # what the other side said last, by project, when it did not go
        self._seen: dict[str, tuple[tuple[str, ...], Said | None]] = {}  # what a run's change was found to be

    # --- the word -------------------------------------------------------------------------------------

    def view(self, space_id: str) -> PutsInView:
        """What the word is given for, or would be; and what stands in its way."""
        daemon = self._runs._need()
        daemon.spaces.get(space_id)  # unknown_ref for a project that is not there
        word = openwork.word(daemon, space_id)
        branch, remote, why = self._stands(space_id, word, open_=word is not None and "open" in word)
        out: PutsInView = {}
        if word is not None:
            given: PutsIn = {
                "since": word["since"],
                "branch": word["branch"],
                "push": word["push"],
                "today": self._today(space_id),
            }
            if "remote" in word:
                given["remote"] = word["remote"]
            if "open" in word:
                given["open"] = True
            out["given"] = given
        if branch is not None:
            out["branch"] = branch
        if remote is not None:
            out["remote"] = remote.address
        if why is not None:
            out["reason"], out["reason_code"] = why.text, why.code
        return out

    def give(self, space_id: str, branch: Any, push: Any, remote: Any, open_: Any = None) -> PutsInView:
        """The person's yes, on what they read. Pieces that wait already are looked at too. `open_`: also for
        work that was done without a sandbox."""
        daemon = self._runs._need()
        if not isinstance(branch, str) or not isinstance(push, bool) or not isinstance(remote, str | None):
            raise ApiError("bad_request", "send the branch, whether it is sent, and where to")
        if not isinstance(open_, bool | None):
            raise ApiError("bad_request", "open is true or false")
        daemon.spaces.get(space_id)
        daemon.spaces.ensure_open(space_id, "nothing starts in it")
        with self._runs._starting:
            now, there, why = self._stands(space_id, None, open_=open_ is True)
            if why is not None:
                raise ApiError("bad_request", why)
            if push and there is None:
                raise ApiError("bad_request", said("runs.word_nowhere"))
            if branch != now or (push and (there is None or remote != there.address)):
                raise ApiError("bad_request", said("runs.word_changed"))
            word: dict[str, Any] = {"since": clock.now_iso(), "branch": branch, "push": push}
            if push:
                word["remote"] = remote
            if open_:
                word["open"] = True
            self._keep_word(space_id, word)
            self._last.pop(space_id, None)
        openwork.announce(daemon, space_id)
        self.kick()
        return self.view(space_id)

    def take_back(self, space_id: str) -> PutsInView:
        """At once: nothing goes in by it from here. A piece that is on its way there arrives."""
        daemon = self._runs._need()
        daemon.spaces.get(space_id)
        self.end(space_id)
        openwork.announce(daemon, space_id)
        return self.view(space_id)

    def end(self, space_id: str) -> None:
        """The word is over: the person took it back, or the project closes."""
        daemon = self._runs._need()
        if openwork.word(daemon, space_id) is None:
            return
        self._keep_word(space_id, None)
        self._leave(lambda now: now[2] == space_id, "taken")
        if not self._runs._starting.acquire(timeout=1):
            return  # a piece is on its way: why the others waited is not shown without the word
        try:
            table = self._runs._table()
            for run in table.of_space(space_id):
                if run.status == "review" and "waits" in run.body and "sent" not in run.place:
                    _unsay(run)
                    table.save(run)
        finally:
            self._runs._starting.release()

    def _keep_word(self, space_id: str, word: dict[str, Any] | None) -> None:
        """Writes the word, and with it on each card that waits where a signature sends its piece."""
        daemon, changed = self._runs._need(), list[str]()
        with daemon.store.tx():
            openwork.keep_word(daemon, space_id, word)
            for run in self._runs._table().of_space(space_id):
                card = run.body.get("card")
                if run.status != "review" or card is None:
                    continue
                held, to = daemon.gate.get(card), self.sends(run)
                if held["state"] == "waiting" and held["args"].get("sends") != to:
                    daemon.gate.amend(card, {"sends": to})
                    changed.append(card)
        for card in changed:  # the windows show it anew
            daemon.events.publish({"type": "card_resolved", "card": daemon.gate.get(card)})

    def sends(self, run: Run) -> str | None:
        """Where a piece is sent when it goes in, by her or by a signature: the word's address."""
        word = openwork.word(self._runs._need(), run.space_id)
        if word is None or not word["push"] or word["branch"] != run.place["base_branch"]:
            return None
        return str(word["remote"])

    def _stands(
        self, space_id: str, word: dict[str, Any] | None, *, open_: bool
    ) -> tuple[str | None, Remote | None, Said | None]:
        """The branch the folder shows, where it is sent, and what keeps the word from being given or, when it
        is (`word`), from doing anything. `open_`: it is, or is to be, for work done without a sandbox too.
        Asked on this computer alone."""
        daemon = self._runs._need()
        try:
            daemon.spaces.ensure_open(space_id, "nothing starts in it")
            git, top = self._runs.folder(space_id)
        except ApiError as e:
            return None, None, _said_of(e)
        try:
            tip, branch = git.head(top)
            if branch is None:
                return None, None, said("runs.detached")
            remote = git.remote_of(top, branch)
        except GitError:
            return None, None, said("openwork.versions.stuck")
        return branch, remote, self._hinders(space_id, word, open_, git, top, tip, branch, remote)

    def _hinders(
        self,
        space_id: str,
        word: dict[str, Any] | None,
        open_: bool,
        git: Git,
        top: Path,
        tip: str,
        branch: str,
        remote: Remote | None,
    ) -> Said | None:
        daemon = self._runs._need()
        road = openwork.roadmap(daemon, space_id)
        if road["containment"] != "sandbox" and not open_:
            return said("runs.word_no_sandbox")
        if not road["checks"] and not road.get("own_tests"):
            return said("runs.word_no_tests")
        if int(daemon.usage.params.number("run_sent_back")) < 1:
            return said("runs.word_no_reader")
        if word is None:
            return None
        try:
            self._runs._clear(git, top, branch)
        except ApiError as e:
            return _said_of(e)
        if branch != word["branch"]:
            return said("runs.word_branch", branch=word["branch"], other=branch)
        if word["push"]:
            if remote is None or remote.address != word["remote"]:
                return said("runs.word_remote", remote=word["remote"])
            if daemon.settings.local_only():
                return said("runs.waits_offline")
            there = git.there(top, remote, branch)
            if there is not None and not git.holds(top, there, tip):
                return said("runs.waits_ahead", remote=remote.address)
        if (most := self._day_used(space_id)) is not None:
            return said("runs.word_day", n=most)
        return self._last.get(space_id)

    def _today(self, space_id: str) -> int:
        began = clock.now().astimezone().replace(hour=0, minute=0, second=0, microsecond=0)
        return self._runs._table().put_in(space_id, clock.iso(began))

    def _day_used(self, space_id: str) -> int | None:
        """The most for one day, once so many went in today."""
        most = int(self._runs._need().usage.params.number("puts_in_day_max"))
        return most if self._today(space_id) >= most else None

    # --- when she looks -------------------------------------------------------------------------------

    @property
    def busy(self) -> bool:
        """Whether a piece is being put in now."""
        return self._now is not None

    def busy_in(self, space_id: str) -> bool:
        now = self._now
        return now is not None and now[2] == space_id

    def kick(self) -> None:
        """Lets her look now, on a thread of its own; nothing starts where nobody gave the word."""
        daemon = self._runs._daemon
        if daemon is None or self._runs._closing:
            return
        if not (openwork.with_word(daemon) or openwork.half_moved(daemon) or self._runs._table().sent()):
            return
        with self._lock:
            self._wanted = True
            if self._thread is None:
                self._thread = threading.Thread(target=self._go, name="puts-in", daemon=True)
                self._thread.start()

    def _go(self) -> None:
        while True:
            with self._lock:
                if not self._wanted or self._runs._closing:
                    self._thread = None
                    return
                self._wanted = False
            try:
                self.look()
            except Exception as e:
                log.warning("finished work was not looked at (%s)", type(e).__name__)

    def close(self) -> None:
        """The app closes: what is being read is left."""
        self._ends.set()

    def wait(self, timeout: float) -> None:
        """Waits until her look has ended: the app closes."""
        thread = self._thread
        if thread is not None and thread is not threading.current_thread():
            thread.join(timeout)

    def look(self) -> None:
        """One pass: a folder that was left half moved, then what was sent and does not stand here yet, then
        each piece that waits, the oldest first."""
        daemon, table = self._runs._need(), self._runs._table()
        for space_id in openwork.half_moved(daemon):
            self._each(self._half_moved, space_id)
        for run in table.sent():
            self._each(self._arrives, run)
        asked: dict[str, str | Said] = {}
        for space_id in openwork.with_word(daemon):
            for run in reversed(table.of_space(space_id)):
                if run.status == "review" and "sent" not in run.place:
                    self._each(lambda one: self._try(one, asked), run)
            self._each(lambda one: self._whole(one, asked), space_id)
            self._each(self._mended, space_id)

    def _each[T](self, what: Callable[[T], None], one: T) -> None:
        if self._runs._closing:
            return
        try:
            what(one)
        except ApiError as e:
            log.info("a finished piece was left as it is: %s", e.code["code"] if e.code else e.error)
        except (GitError, AssertionError, OSError) as e:
            log.warning("a finished piece was not looked at (%s)", type(e).__name__)

    def stopped(self, run_id: str) -> None:
        """The person pressed Stop on the run she tries now."""
        self._leave(lambda now: now[0] == run_id, "stopped")

    def give_way(self, card_id: str) -> None:
        """The person answers the card themselves: she leaves it."""
        self._leave(lambda now: now[1] == card_id, "person")

    def _leave(self, which: Callable[[tuple[str, str, str]], bool], why: str) -> None:
        with self._lock:
            now = self._now
            if now is None or not which(now):
                return
            self._left = self._left or why
            self._ends.set()
        with self._runs._lock:
            live = self._runs._checking.get(now[0])
        if live is not None:
            live.end("runs.stopped")

    # --- one piece ------------------------------------------------------------------------------------

    def _try(self, run: Run, asked: dict[str, str | Said]) -> None:
        """Puts a waiting piece in when all holds, else writes down why it waits."""
        daemon = self._runs._need()
        word = openwork.word(daemon, run.space_id)
        if word is None or daemon.renewal.holds():  # she is about to start again, and begins nothing new
            return
        git, top = self._runs.folder(run.space_id)
        why = self._rules(git, top, run, word) or self._turn(git, run) or self._day_full(run.space_id)
        if why is not None:
            if why.code["code"] == "runs.merge_order":
                under = self._beneath(run)
                if whole.refused(run, under):
                    why = said("runs.waits_whole", n=len(under))
                elif whole.too_large(run, under):
                    why = said("runs.waits_whole_large", n=len(under))
            if why.code["code"] in ("runs.waits_whole", "runs.waits_objections") and self._tried_out(run):
                why = said("runs.waits_rounds", n=mending.ROUNDS)
            self._waits(run, why)
            return
        if self._rests(run, word):
            return
        try:
            why = self._ready(git, top, run, word, asked)
        except GitError as e:
            log.warning("the way of a finished piece was not seen (%s)", e)
            why = said("openwork.versions.stuck")
        if why is not None:
            self._waits(run, why, word, later=True)
            return
        if not self._takes(run):
            return
        try:
            daemon.gate.resolve(run.body["card"], "approve", word=word["since"])
        except ApiError as e:
            self._came_back(run.id, word, e)
        finally:
            asked.pop(run.space_id, None)  # the branch there may be another by now
            self._lets_go()

    def _takes(self, run: Run) -> bool:
        """Whether its card still waits: then it is the one she tries now, until `_lets_go`."""
        card = run.body.get("card")
        if card is None or self._runs._need().gate.get(card)["state"] != "waiting":
            return False
        with self._lock:
            self._now, self._left = (run.id, card, run.space_id), None
            self._ends.clear()
        if self._runs._closing:
            self._lets_go()
            return False
        return True

    def _lets_go(self) -> None:
        with self._lock:
            self._now = self._left = None

    # --- several pieces as one (ADR 0236) -------------------------------------------------------------

    def _whole(self, space_id: str, asked: dict[str, str | Said]) -> None:
        """Puts in, as one, pieces of which one is held by the second reader and a later one is not: when the
        same reader, shown all of it as one change, holds nothing against it any more."""
        daemon = self._runs._need()
        word = openwork.word(daemon, space_id)
        if word is None or daemon.renewal.holds() or self._day_full(space_id) is not None:
            return
        git, top = self._runs.folder(space_id)
        found = self._pile(git, top, space_id, word)
        if found is None:
            return
        last, under, change = found
        if self._rests(last, word) or whole.rests(last, under):
            return
        if (why := self._ready(git, top, last, word, asked, as_one=True)) is not None:
            self._waits(last, why, word, later=True)
            return
        if not self._takes(last):
            return
        try:
            if not whole.passed(last, under) and not self._reads(last, under, change):
                if self._left == "stopped":
                    self._waits(last, said("runs.waits_stopped"), word)
                return
            self._mark(under, last.id)
            try:
                daemon.gate.resolve(last.body["card"], "approve", word=word["since"])
            except ApiError as e:
                self._came_back(last.id, word, e)
            after = self._runs._table().get(last.id)
            if after is None or (after.status != "done" and "sent" not in after.place):
                self._mark(under, None)
        finally:
            asked.pop(space_id, None)
            self._lets_go()

    def _pile(
        self, git: Git, top: Path, space_id: str, word: dict[str, Any]
    ) -> tuple[Run, list[Run], str] | None:
        """The newest piece that holds by itself, what it builds on that is not in yet, the oldest first, and
        their change. None when nothing but a reader's word is missing anywhere, or when it was read already
        and something is left: then a newer piece has to come."""
        for last in self._runs._line(space_id, top, word["branch"]):
            if "sent" in last.place or self._rules(git, top, last, word) is not None:
                continue
            if whole.refused(last, self._beneath(last)):
                return None  # asked of the rows alone: a long line would have git asked for each, each minute
            under = self._under(git, last)
            if not any(run.body.get("objections") or _unread(run) for run in under):
                return None  # each goes in by itself
            if whole.refused(last, under):
                return None
            if whole.too_large(last, under) or not self._as_one(git, top, last, under, word):
                continue
            if whole.fits(change := whole.patch(git, top, word["branch"], last)):
                return last, under, change
            with self._runs._starting:  # said on it, and an older piece with less beneath it may do
                fresh = self._runs._table().get(last.id)
                if fresh is not None and fresh.status == "review":
                    whole.note_large(fresh, under)
                    self._runs._table().save(fresh)
        return None

    def _beneath(self, last: Run) -> list[Run]:
        """The pieces it builds on that wait, the oldest first."""
        table = self._runs._table()
        found = [table.get(run_id) for run_id in reversed(last.body.get("builds_on", []))]
        return [run for run in found if run is not None and run.status == "review"]

    def _under(self, git: Git, last: Run) -> list[Run]:
        """Those of them that are not in the branch by another way."""
        return [run for run in self._beneath(last) if not self._runs._is_in(git, run)]

    def _as_one(self, git: Git, top: Path, last: Run, under: list[Run], word: dict[str, Any]) -> bool:
        """Whether the pieces may go in with `last`: all but the reader's word holds of each, its branch holds
        each as it is, and nothing that was left out or taken back is among it."""
        if not under or self._runs._missing(git, last):
            return False
        tip, head = git.tip_of(top, word["branch"]), last.place["head"]
        return not any(
            "sent" in run.place
            or self._rules(git, top, run, word, read=False) is not None
            or line.brings_back(git, top, run, tip)
            or not git.holds(top, head, run.place["head"])
            for run in (*under, last)
        )

    def brings_all(self, git: Git, top: Path, run: Run) -> bool:
        """Asked by `Runs._merge`, which holds the folder: whether the piece goes in now with all it builds
        on, as it was read. Something may have been signed, left out or built anew since."""
        word = openwork.word(self._runs._need(), run.space_id)
        if word is None or "whole" not in run.place:
            return False
        under = self._under(git, run)
        return whole.passed(run, under) and self._as_one(git, top, run, under, word)

    def _reads(self, last: Run, under: list[Run], change: str) -> bool:
        """The reading of the pieces as one, by who reads this project's work and nobody in their place."""
        runs = self._runs
        ask = runs._reader(last, stand_in=False)
        found = reading.Whole("unsure")
        if ask is not None:
            held = whole.held_so_far([*under, last])
            try:
                with call_limits(CallLimits(cancel=self._ends)):
                    found = whole.read(ask, last, under, held, change, serious=self._mends(last.space_id))
            except EngineError as e:
                log.info("several pieces were not read as one (%s)", type(e).__name__)
        if self._left or runs._closing:
            return False
        with runs._starting:
            fresh = runs._table().get(last.id)
            if fresh is None or fresh.status != "review":
                return False
            whole.keep(fresh, under, found)
            runs._table().save(fresh)
        if found.verdict == "again":
            self._waits(fresh, said("runs.waits_whole", n=len(under)))
        if found.later and mending.keep_later(runs._need(), last.space_id, found.later):
            openwork.announce(runs._need(), last.space_id)
        return found.verdict == "accept"

    # --- what is held against them is mended (ADR 0239) -----------------------------------------------

    def _mends(self, space_id: str) -> bool:
        return bool(openwork.roadmap(self._runs._need(), space_id).get("mends"))

    def _tried_out(self, run: Run) -> bool:
        """Whether she had it mended as often as she may."""
        table = self._runs._table()
        return self._mends(run.space_id) and (
            mending.rounds(table, run, self._beneath(run)) >= mending.ROUNDS
        )

    def _mended(self, space_id: str) -> None:
        """Queues the goal that settles what is held against the newest waiting piece and those beneath it,
        when nobody works there and nothing else, which only the person can settle, keeps them."""
        runs = self._runs
        daemon, table = runs._need(), runs._table()
        word = openwork.word(daemon, space_id)
        if word is None or not self._mends(space_id) or daemon.renewal.holds():
            return
        if mending.settle(daemon, table, space_id):
            openwork.announce(daemon, space_id)
        if not daemon.both.acts(space_id) or daemon.swarms.holds(space_id):
            return
        if any(run.status == "running" for run in table.of_space(space_id)):
            return
        git, top = runs.folder(space_id)
        waiting = runs._line(space_id, top, word["branch"])
        if not waiting or "sent" in waiting[0].place:
            return
        last = waiting[0]
        under = self._beneath(last)
        held = mending.remarks(waiting, under)
        if not held or any(
            self._rules(git, top, run, word, read=False) is not None for run in (*under, last)
        ):
            return
        if mending.queue(daemon, table, last, under, held):
            openwork.announce(daemon, space_id)

    def _mark(self, under: list[Run], last_id: str | None) -> None:
        """Notes on pieces with which one they go in: they end with it, also when that is heard late."""
        table = self._runs._table()
        with self._runs._starting:
            for run in under:
                fresh = table.get(run.id)
                if fresh is None or fresh.status != "review":
                    continue
                if last_id is None:
                    fresh.place.pop("went_with", None)
                else:
                    fresh.place["went_with"] = last_id
                table.save(fresh)

    def _went_not(self, last: Run) -> None:
        """What was sent of `last` never arrived, so nothing went in with it."""
        table = self._runs._table()
        for run in table.of_space(last.space_id):
            if run.place.get("went_with") == last.id and run.status != "done":
                del run.place["went_with"]
                table.save(run)

    def came_with(self, git: Git, last: Run) -> list[Run]:
        """The pieces that went in with `last` and are not written down so yet: their work is in the branch by
        now. One the person left out after it had been sent is among them."""
        return [
            run
            for run in reversed(self._runs._table().of_space(last.space_id))
            if run.status in ("review", "stopped")
            and run.place.get("went_with") == last.id
            and git.merged(Path(run.place["repo"]), run.place["head"], run.place["base_branch"])
        ]

    def _day_full(self, space_id: str) -> Said | None:
        most = self._day_used(space_id)
        return None if most is None else said("runs.word_day", n=most)

    def _rules(
        self, git: Git, top: Path, run: Run, word: dict[str, Any], *, read: bool = True
    ) -> Said | None:
        """What has to hold of the piece itself; why it does not. `read`: what its reader said counts too."""
        body, place = run.body, run.place
        if place["repo"] != str(top):
            return said("runs.merge_no_folder")
        if place["base_branch"] != word["branch"]:
            return said("runs.waits_branch", branch=word["branch"], other=place["base_branch"])
        if not body["sandboxed"] and not word.get("open"):
            return said("runs.waits_open")
        assert body["branch"] != place["base_branch"], "work is done on a branch of its own"
        if body.get("restored"):
            return said("runs.waits_restored")
        if (why := _passed(body["checks"])) is not None:
            return why
        road = openwork.roadmap(self._runs._need(), run.space_id)
        if "unchecked" in place and not road["checks"] and not road.get("own_tests"):
            return said("runs.waits_untested")  # it moved since they passed, and nothing would try it again
        if body.get("tests_gone"):
            return said("runs.waits_tests_gone", files=body["tests_gone"][:_FILES])
        if read and body.get("objections"):
            return said("runs.waits_objections")
        if read and _unread(run):
            return said("runs.waits_unread")
        if body.get("yours_gone"):
            return said("runs.waits_yours_gone")
        return self._found(git, top, run)

    def _found(self, git: Git, top: Path, run: Run) -> Said | None:
        """What its change touches, looked at once for each commit it stands at."""
        at = (run.place["base"], run.place.get("head", ""))
        if (had := self._seen.get(run.id)) is not None and had[0] == at:
            return had[1]
        if not at[1] or not git.has(top, at[1]):
            return said("runs.merge_gone")
        found = _runs_by_itself(git, top, *at)
        self._seen[run.id] = (at, found)
        return found

    def _turn(self, git: Git, run: Run) -> Said | None:
        """What it was built on goes in before it."""
        for under_id in reversed(run.body.get("builds_on", [])):  # the oldest first
            under = self._runs._table().get(under_id)
            if under is not None and under.status == "review" and not self._runs._is_in(git, under):
                return said("runs.merge_order", goal=under.body["title"])
        return None

    def _ready(
        self,
        git: Git,
        top: Path,
        run: Run,
        word: dict[str, Any],
        asked: dict[str, str | Said],
        *,
        as_one: bool = False,
    ) -> Said | None:
        """The way to the merge, as far as it can be seen without trying: the other side is reached and the
        folder stands where it does, and nothing of the person's is in the way. `as_one`: what it builds on
        goes in with it."""
        daemon = self._runs._need()
        if word["push"]:
            if daemon.settings.local_only():
                return said("runs.waits_offline")
            if run.space_id not in asked:
                asked[run.space_id] = self._asks(run.space_id, git, top, word)
            there = asked[run.space_id]
            if isinstance(there, Said):
                return there
        with self._runs._starting:
            try:
                if word["push"] and (why := self._forward(run.space_id, git, top, word, str(there))):
                    return why
                self._runs._guards.settle(git, top)
                tip = self._runs._clear(git, top, word["branch"])
            except ApiError as e:
                return _said_of(e)
            head, base = run.place["head"], run.place["base"]
            plain = as_one or git.holds(top, tip, base)
            tree = git.merged_tree(top, tip, head, None if plain else base)
            if tree is not None and (
                way := git.in_the_way(top, git.paths(top, tip, tree, "--diff-filter=d"))
            ):
                return said("runs.merge_in_way", files=versions.in_words(way))
        return None

    def merge(self, card: Card, word: str) -> str:
        """`Runs.merge` on the word given at `word`: the same way, begun anew when the branch moved on. With
        `push` a piece that is there already is only written down."""
        run_id = str(card["args"].get("run", ""))
        run = self._runs._table().get(run_id)
        if run is not None and "sent" in run.place:
            with self._runs._starting:
                if self._stands_here(run):
                    self._runs._merged(run, word)
                    return self._in_words(run, word)
        for n in range(TRIES):
            if n and (why := self._again_from_there(card["space_id"])) is not None:
                raise ApiError("bad_request", why)
            try:
                tip = self._runs._merge(card, None)[1]
                if tip is not None:
                    already = self._runs._check_merged(run_id, tip)
                    after = self._runs._table().get(run_id)
                    checks = after.body.get("merged_checks", []) if after is not None else []
                    if (why := _passed(checks)) is not None:
                        raise ApiError("bad_request", why)
                    from athena.runs.service import _Checked  # it is built on this module

                    self._runs._merge(card, _Checked(tip, already))
            except ApiError as e:
                if e.code is None or e.code["code"] != "runs.merge_moved":
                    raise
                continue
            done = self._runs._table().get(run_id)
            return self._in_words(done, word) if done is not None else said("runs.merged").text
        raise ApiError("bad_request", self._moving(card["space_id"]))

    def sign(self, card: Card) -> str | None:
        """A piece the person signed while the word stands that pieces are sent: it goes the way hers do,
        there first. None when it is not sent: then it goes in as ever. What `_rules` holds back is theirs to
        put in all the same; what is never sent (`_tells`, a version of theirs that is not there) no signature
        sends either."""
        runs, run_id = self._runs, str(card["args"].get("run", ""))
        run = runs._table().get(run_id)
        if run is None or run.status != "review" or run.space_id != card["space_id"]:
            return None
        if (to := self._as_read(card, run)) is None:
            return None
        there = said("runs.put_in_sent", remote=to).text
        why: Said | None
        for _ in range(TRIES):
            if runs._need().settings.local_only():
                raise ApiError("bad_request", said("runs.waits_offline"))
            if (why := self._again_from_there(card["space_id"])) is not None:
                raise ApiError("bad_request", _to_sign(why))
            if self._had_arrived(run_id):
                return f"{said('runs.merged').text} {there}"
            try:
                told, tip = runs._merge(card, None)
                if tip is not None:
                    from athena.runs.service import _Checked  # it is built on this module

                    told = runs._merge(card, _Checked(tip, runs._check_merged(run_id, tip)))[0]
            except ApiError as e:
                if e.code is not None and e.code["code"] == "runs.merge_moved":
                    continue
                raise ApiError(e.error, _to_sign(_said_of(e)) if e.code else e.reason) from None
            return f"{told} {there}"
        raise ApiError("bad_request", said("runs.sign_moving", remote=to))

    def _as_read(self, card: Card, run: Run) -> str | None:
        """Where the piece is sent, when the card says so; else the card says it from now on, and is read
        again before it is signed."""
        to, was = self.sends(run), card["args"].get("sends")
        if to == was:
            return to
        self._runs._need().gate.amend(card["id"], {"sends": to})
        raise ApiError("bad_request", said("runs.sends_now", remote=to) if to else said("runs.sends_not"))

    def _had_arrived(self, run_id: str) -> bool:
        """A piece that was sent before and of which no answer came, now that the folder stands where the
        other side does: it stands here and that is written down, or it never arrived and is sent anew."""
        runs = self._runs
        with runs._starting:
            run = runs._table().get(run_id)
            if run is None or "sent" not in run.place:
                return False
            if self._stands_here(run):
                runs._merged(run)
                return True
            del run.place["sent"]
            runs._table().save(run)
            self._went_not(run)
            return False

    def _moving(self, space_id: str) -> Said:
        word = openwork.word(self._runs._need(), space_id)
        if word is None or not word["push"]:
            return said("runs.merge_moved")
        return said("runs.waits_moving", remote=word["remote"])

    def _again_from_there(self, space_id: str) -> Said | None:
        """The branch moved on: the folder follows it before the piece is tried again."""
        word = openwork.word(self._runs._need(), space_id)
        if word is None:
            return said("runs.waits_taken_back")
        if not word["push"]:
            return None
        git, top = self._runs.folder(space_id)
        there = self._asks(space_id, git, top, word)
        if isinstance(there, Said):
            return there
        with self._runs._starting:
            return self._forward(space_id, git, top, word, there)

    def _in_words(self, run: Run, word: str) -> str:
        git, on = self._runs._git(), local_day(word)
        into = self._runs._is_in_words(git, Path(run.place["repo"]))
        version = into.code["values"].get("version")
        put = (
            said("runs.put_in", day=on)
            if version is None
            else said("runs.put_in_as", version=version, day=on)
        )
        given = openwork.word(self._runs._need(), run.space_id)
        if given is None or not given["push"]:
            return put.text
        return f"{put.text} {said('runs.put_in_sent', remote=given['remote']).text}"

    # --- the last step --------------------------------------------------------------------------------

    def goes_in(self, git: Git, top: Path, run: Run, card: Card, tip: str, tree: str, message: str) -> None:
        """The merge itself, from `Runs._merge`, which holds the folder: what may have changed since she began
        is asked once more, then the piece goes in here, or there first and then here."""
        daemon = self._runs._need()
        word = openwork.word(daemon, run.space_id)
        if self._left in ("person", "stopped") or self._runs._closing:
            raise ApiError("bad_request", said("runs.merged_stopped"))
        if self._left or word is None or word["since"] != card["args"].get("by_word"):
            raise ApiError("bad_request", said("runs.waits_taken_back"))
        head = run.place["head"]
        if (why := self._rules(git, top, run, word) or _runs_by_itself(git, top, tip, tree)) is not None:
            raise ApiError("bad_request", why)
        if not word["push"]:
            git.merge(top, head, message)
            return
        self._there_first(git, top, run, card, word, tip, tree, message)

    def _there_first(
        self,
        git: Git,
        top: Path,
        run: Run,
        card: Card,
        word: dict[str, Any],
        tip: str,
        tree: str,
        message: str,
    ) -> None:
        """The merge as a commit no branch points to: sent, and then the folder follows."""
        daemon, head = self._runs._need(), run.place["head"]
        remote = git.remote_of(top, word["branch"])
        if remote is None or remote.address != word["remote"] or daemon.settings.local_only():
            code = "runs.waits_offline" if daemon.settings.local_only() else ""
            raise ApiError(
                "bad_request", said(code) if code else said("runs.word_remote", remote=word["remote"])
            )
        there = git.there(top, remote, word["branch"])
        if there != tip:  # it moved on, or the person's folder did
            behind = there is not None and git.holds(top, there, tip)
            why = said("runs.merge_moved") if behind else said("runs.waits_ahead", remote=remote.address)
            raise ApiError("bad_request", why)
        sha = git.commit_of(top, tree, [tip, head], message)
        if (told := _tells(git, top, tip, sha)) is not None:
            raise ApiError("bad_request", told)
        self._sends(git, top, run, card, remote, word, sha)

    def _sends(
        self, git: Git, top: Path, run: Run, card: Card, remote: Remote, word: dict[str, Any], sha: str
    ) -> None:
        daemon, table = self._runs._need(), self._runs._table()
        by = "" if "by_word" in card["args"] else "person"  # who is told that it is in, if she hears it late
        sent = {"sha": sha, "since": word["since"], "remote": remote.address, "by": by}
        run.place["sent"] = json.dumps(sent)
        table.save(run)
        try:
            self._runs._git(PUSH_S).push(top, remote, word["branch"], sha)
        except NotThere as e:
            if e.how != "away":  # it said no, so it is not there
                run.place.pop("sent")
                table.save(run)
                raise ApiError("bad_request", _why_not(e, remote.address, word["branch"])) from None
            why = said("runs.waits_unsure", remote=remote.address)
            note_receipt(target=remote.address, outcome="unknown", reason=why.text)
            raise daemon.gate.maybe(card["id"], why) from None
        try:  # the person may have worked in the folder meanwhile
            self._runs._clear(git, top, word["branch"])
            self._move(run.space_id, git, top, sha)
        except (ApiError, GitError) as e:
            stuck = said("openwork.versions.stuck")
            why = said(
                "runs.waits_sent",
                remote=remote.address,
                why=(_said_of(e) if isinstance(e, ApiError) else stuck).code,
            )
            note_receipt(target=remote.address, outcome="unknown", reason=why.text)
            raise daemon.gate.maybe(card["id"], why) from None

    def signed_in(self, git: Git, top: Path, run: Run, card: Card, tip: str, tree: str, message: str) -> None:
        """The merge of a piece the person signed: there first where pieces are sent. Else, when she had sent
        it and nobody knows whether it arrived, that very commit goes in, so that there and here do not come
        to hold two."""
        if self._as_read(card, run) is not None:  # asked once more: minutes may have passed
            word = openwork.word(self._runs._need(), run.space_id)
            if word is None:
                raise ApiError("bad_request", said("runs.sends_not"))
            self._there_first(git, top, run, card, word, tip, tree, message)
            return
        sha, head = _sent(run).get("sha", ""), run.place["head"]
        if not sha or not git.has(top, sha) or not git.holds(top, sha, head):
            git.merge(top, head, message)
        elif git.holds(top, sha, tip):
            git.forward(top, sha)
        else:
            git.merge(top, sha, message)

    # --- what was sent --------------------------------------------------------------------------------

    def unsure(self, card: Card) -> str | None:
        """What to say of a card whose run was cut off after its piece had been sent."""
        run = self._runs._table().get(str(card["args"].get("run", "")))
        if run is None or "sent" not in run.place:
            return None
        return said("runs.waits_unsure", remote=_sent(run)["remote"]).text

    def _stands_here(self, run: Run) -> bool:
        git, top, branch = self._runs._git(), Path(run.place["repo"]), run.place["base_branch"]
        return any(
            git.merged(top, sha, branch) for sha in (_sent(run)["sha"], run.place.get("head", "")) if sha
        )

    def _arrives(self, run: Run) -> None:
        """A piece that was sent and does not stand here yet: it is looked for there, and the folder follows.
        One that never arrived is an ordinary waiting piece again."""
        sent, runs = _sent(run), self._runs
        if run.status not in ("review", "stopped", "failed"):
            return
        with runs._starting:
            here = self._stands_here(run)
        if here:
            self._is_in(run)
            return
        if self._rests(run, sent):
            return
        git, top = runs.folder(run.space_id)
        branch, word = run.place["base_branch"], {**sent, "branch": run.place["base_branch"]}
        remote = git.remote_of(top, branch)
        known = git.there(top, remote, branch) if remote and remote.address == sent["remote"] else None
        if known is None or not git.holds(top, known, sent["sha"]):
            if runs._need().settings.local_only():
                self._waits(run, said("runs.waits_offline"), sent, later=True)
                return
            known_now = self._asks(run.space_id, git, top, word)
            if isinstance(known_now, Said):
                self._waits(run, said("runs.waits_unsure", remote=sent["remote"]), sent, later=True)
                return
            known = known_now
        # the piece itself counts: a try of hers that was cut off may have arrived after the next one was made
        if not any(git.holds(top, known, sha) for sha in (sent["sha"], run.place.get("head", "")) if sha):
            with runs._starting:
                fresh = runs._table().get(run.id)
                if fresh is not None and _sent(fresh).get("sha") == sent["sha"]:  # not one sent since
                    del fresh.place["sent"]
                    self._went_not(fresh)
                    _unsay(fresh)
                    runs._table().save(fresh)
                    if (card := fresh.body.get("card")) is not None:
                        runs._need().gate.amend(card, {"interrupted": None})
            return
        with runs._starting:
            why = self._forward(run.space_id, git, top, word, known)
        if why is not None:
            self._waits(run, said("runs.waits_sent", remote=sent["remote"], why=why.code), sent, later=True)
            return
        self._is_in(run)

    def _is_in(self, run: Run) -> None:
        """Writes down that a piece that was sent stands here: by its card, or, when the person had left it
        out after it was sent, as what it is all the same. One they had signed is theirs."""
        runs, since = self._runs, None if _sent(run).get("by") else _sent(run)["since"]
        daemon = runs._need()
        card = run.body.get("card")
        if since is None and run.status == "review" and card is not None:
            there = said("runs.put_in_sent", remote=_sent(run)["remote"]).text
            with runs._starting, daemon.store.tx():  # the run and its card end together
                if daemon.gate.get(card)["state"] == "waiting" and self._had_arrived(run.id):
                    daemon.gate.settle(card, f"{said('runs.merged').text} {there}")
            return
        if run.status == "review" and card is not None and daemon.gate.get(card)["state"] == "waiting":
            daemon.gate.resolve(card, "approve", word=since)
            return
        with runs._starting:
            fresh = runs._table().get(run.id)
            if fresh is None or "sent" not in fresh.place or fresh.status == "done":
                return
            if fresh.status != "review":
                late = said("runs.put_in_late", remote=_sent(run)["remote"])
                fresh.body["reason"], fresh.body["reason_code"] = late.text, late.code
            fresh.place.pop("kept", None)
            runs._merged(fresh, since)
            goals = openwork.roadmap(daemon, fresh.space_id)["goals"]
            if any(g["id"] == fresh.body["goal"] and g["status"] == "proposed" for g in goals):
                runs._goal(fresh, "done")
        openwork.announce(daemon, run.space_id)

    # --- the folder and the other side ----------------------------------------------------------------

    def _asks(
        self, space_id: str, git: Git, top: Path, word: dict[str, Any], timeout: float = FETCH_S
    ) -> str | Said:
        """The commit the branch stands at there, asked now; or why nobody knows."""
        remote = git.remote_of(top, word["branch"])
        if remote is None or remote.address != word["remote"]:
            return said("runs.word_remote", remote=word["remote"])
        try:
            there = self._runs._git(timeout).fetch(top, remote, word["branch"])
        except NotThere as e:
            self._last[space_id] = _why_not(e, remote.address, word["branch"])
            return self._last[space_id]
        self._last.pop(space_id, None)
        return there

    def before_begin(self, space_id: str, git: Git, top: Path, branch: str) -> bool:
        """Before a run begins, which holds the folder: it is moved forward to what is there. Whether that was
        asked and it stands so. Nothing here keeps a run from beginning on what is here."""
        daemon = self._runs._need()
        word = openwork.word(daemon, space_id)
        if word is None or not word["push"] or word["branch"] != branch or daemon.settings.local_only():
            return False
        try:
            there = self._asks(space_id, git, top, word, BEGIN_FETCH_S)
            why = there if isinstance(there, Said) else self._forward(space_id, git, top, word, there)
        except GitError:
            return False
        return why is None

    def _forward(self, space_id: str, git: Git, top: Path, word: dict[str, Any], there: str) -> Said | None:
        """Moves the folder forward to what the branch is there; why it does not go. Versions that are not
        there are the person's, and stay as they are."""
        self._runs._guards.settle(git, top)
        try:
            tip = self._runs._clear(git, top, word["branch"])
        except ApiError as e:
            return _said_of(e)
        if tip == there:
            return None
        if not git.holds(top, there, tip):
            return said("runs.waits_ahead", remote=word["remote"])
        if way := git.in_the_way(top, git.paths(top, tip, there, "--diff-filter=d")):
            return said("runs.merge_in_way", files=versions.in_words(way))
        try:
            self._move(space_id, git, top, there)
        except GitError as e:  # a file another program holds, or a large one that could not be fetched
            log.warning("a folder was not moved forward (%s)", e)
            return said("runs.waits_unwritten", remote=word["remote"])
        openwork.announce(self._runs._need(), space_id)
        return None

    def _half_moved(self, space_id: str) -> None:
        """A move that a daemon died in: when the branch did not follow, what git had written already goes
        back, and nothing else does."""
        with self._runs.at_folder(space_id) as (git, top):
            half = openwork.moving(self._runs._need(), space_id)
            if half is None or git.unclean(top) == "busy":
                return
            if git.has(top, half) and not git.holds(top, "HEAD", half):
                git.put_back(top, half)
            openwork.note_moving(self._runs._need(), space_id, None)

    def _move(self, space_id: str, git: Git, top: Path, sha: str) -> None:
        """`Git.forward`, of which a daemon that dies in the middle leaves word."""
        daemon = self._runs._need()
        openwork.note_moving(daemon, space_id, sha)
        try:
            git.forward(top, sha)
        except GitError:
            openwork.note_moving(daemon, space_id, None)
            raise
        openwork.note_moving(daemon, space_id, None)

    # --- why it waits ---------------------------------------------------------------------------------

    def _came_back(self, run_id: str, word: dict[str, Any], problem: ApiError) -> None:
        """A try did not go: it is tried again later, built again, or left to the person."""
        run = self._runs._table().get(run_id)
        if run is None or run.status != "review" or self._runs._closing or self._left in ("person", "taken"):
            return
        if self._left == "stopped":
            self._waits(run, said("runs.waits_stopped"), word)
            return
        code = problem.code["code"] if problem.code else ""
        why = _said_of(problem)
        if "sent" in run.place:
            self._waits(run, why, _sent(run), later=True)
            return
        if code in _AGAIN and self._may_build_again(run):
            try:
                self._runs.way(run.id, "again", word=word["since"])
                return
            except ApiError as e:
                log.info("a piece was not built again: %s", e.code["code"] if e.code else e.error)
        tried = int(_put(run).get("n", 0))
        later = code in _PASSES or not code or (code in _COSTLY and tried + 1 < COSTLY_TRIES)
        self._waits(run, why, word, later=later)

    def _may_build_again(self, run: Run) -> bool:
        """Once for a goal; and no single agent builds a swarm's chapter again."""
        fresh = self._runs._table().get(run.id)
        if fresh is None or fresh.status != "review" or "swarm" in run.body:
            return False
        if whole.kept(fresh).get("verdict") == "accept":  # it alone is not what did not go
            return False
        return not any(
            "again_by_her" in one.place
            for one in self._runs._table().of_space(run.space_id)
            if one.body["goal"] == run.body["goal"]
        )

    def _rests(self, run: Run, word: dict[str, Any]) -> bool:
        """Whether a piece is not to be tried now: its pause is not over, or it was left to the person, which
        holds until the word is given anew or the piece itself is another."""
        put = _put(run)
        if put.get("since") != word["since"] or put.get("head") != run.place.get("head"):
            return False
        if put.get("held"):
            return True
        until = clock.parse_iso(put.get("next", ""))
        return until is not None and clock.now() < until

    def _waits(self, run: Run, why: Said, word: dict[str, Any] | None = None, *, later: bool = False) -> None:
        """Writes down why a piece waits, and with `word` when it is tried again: `later`, after a pause that
        grows, else not before something about it is another."""
        daemon = self._runs._need()
        with self._runs._starting:
            table = self._runs._table()
            fresh = table.get(run.id)
            if fresh is None or fresh.status == "done":
                return
            was = (fresh.body.get("waits_code"), fresh.place.get("put"))
            fresh.body["waits"], fresh.body["waits_code"] = why.text, why.code
            if word is not None:
                had = _put(fresh)
                same = (had.get("since"), had.get("head")) == (word["since"], fresh.place.get("head"))
                n = int(had.get("n", 0)) + 1 if same else 1
                put: dict[str, Any] = {"since": word["since"], "head": fresh.place.get("head"), "n": n}
                if later:
                    pause = PAUSES_MIN[min(n, len(PAUSES_MIN)) - 1]
                    put["next"] = clock.iso(clock.now() + timedelta(minutes=pause))
                else:
                    put["held"] = True
                fresh.place["put"] = json.dumps(put)
            if was == (why.code, fresh.place.get("put")):
                return
            table.save(fresh)
        if was[0] != why.code:
            openwork.announce(daemon, run.space_id)


def _said_of(problem: ApiError) -> Said:
    return Said(problem.reason, problem.code) if problem.code else said("openwork.versions.stuck")


def _to_sign(why: Said) -> Said:
    """The same reason for somebody who signed: it is theirs to try again."""
    code = {
        "runs.waits_away": "runs.sign_away",
        "runs.waits_sign_in": "runs.sign_sign_in",
        "runs.waits_moving": "runs.sign_moving",
    }.get(why.code["code"])
    return said(code, **why.code["values"]) if code else why


def _sent(run: Run) -> dict[str, str]:
    """The commit a piece was sent as, by the word of when, and where to."""
    found: dict[str, str] = json.loads(run.place.get("sent", "{}"))
    return found


def _put(run: Run) -> dict[str, Any]:
    found: dict[str, Any] = json.loads(run.place.get("put", "{}"))
    return found


def _unsay(run: Run) -> None:
    for word in ("waits", "waits_code"):
        run.body.pop(word, None)
    run.place.pop("put", None)


def local_day(at: str) -> str:
    when = clock.parse_iso(at)
    return day(when.astimezone()) if isinstance(when, datetime) else at


def _why_not(e: NotThere, remote: str, branch: str) -> Said:
    if e.how == "behind":
        return said("runs.merge_moved")
    if e.how == "sign_in":
        return said("runs.waits_sign_in", remote=remote)
    if e.how == "missing":
        return said("runs.waits_missing", remote=remote, branch=branch)
    if e.how == "refused":
        why = "".join(c for c in e.why if c.isprintable())
        return said("runs.waits_refused", remote=remote, why=why) if why else (
            said("runs.waits_refused_unsaid", remote=remote)
        )  # fmt: skip
    return said("runs.waits_away", remote=remote)


def _unread(run: Run) -> bool:
    """Whether nobody read it to the end. The pieces of a swarm's chapter had each its own reader, who says
    what is open in `objections`."""
    return run.body.get("reading") not in ("clean", "mended") and "swarm" not in run.body


def _passed(checks: Iterable[RunCheck]) -> Said | None:
    """Why these checks are not enough: each has to have passed at once, and one to say that a test ran."""
    checks = list(checks)
    for one in checks:
        if not one["ok"] or one.get("second") or one.get("already"):
            return said("runs.waits_check", command=one["command"])
    return None if any(one.get("tests") for one in checks) else said("runs.waits_untested")


# --- what a change touches ----------------------------------------------------------------------------------


def _runs_by_itself(git: Git, top: Path, old: str, new: str) -> Said | None:
    """What of a change runs by itself on a computer or where the code is sent."""
    changed = git.paths(top, old, new)
    hooks = _own_hooks(git, top)
    found = [path for path in changed if _by_itself(path, hooks)]
    packages = [path for path in changed if PurePosixPath(path.lower()).name == "package.json"]
    if packages:
        was, now = git.held(top, old), git.held(top, new)
        for path in packages:
            one, other = (_steps(git, top, held.get(path)) for held in (was, now))
            if one is None or other is None or one != other:
                found.append(path)
    return (
        said("runs.waits_by_itself", files=versions.in_words(list(dict.fromkeys(found)))) if found else None
    )


def _own_hooks(git: Git, top: Path) -> str:
    """The folder of the project the person's git takes its hooks from, when it is one."""
    done = git._run(["config", "--show-scope", "--type=path", "--get-all", "core.hooksPath"], cwd=top)
    said_by = [line.partition("\t") for line in done.stdout.splitlines()]
    # `command` is the one her own git is given
    at = next((at for scope, _, at in reversed(said_by) if scope != "command"), "").replace("\\", "/")
    root = str(top).replace("\\", "/").rstrip("/") + "/"
    if at.lower().startswith(root.lower()):
        at = at[len(root) :]
    at = at.removeprefix("./").strip("/").lower()
    return "" if not at or at.startswith("..") or ":" in at else at


def _by_itself(path: str, hooks: str) -> bool:
    low = path.lower()
    if not _BY_ITSELF.isdisjoint(low.split("/")):
        return True
    if any(low == one or low.startswith(f"{one}/") or low.endswith(f"/{one}") for one in _BY_ITSELF_AT):
        return True
    return bool(hooks) and (low == hooks or low.startswith(f"{hooks}/"))


def _steps(git: Git, top: Path, at: tuple[str, str, int] | None) -> dict[str, Any] | None:
    """What a package.json has run at an install or a git command; None for one that cannot be read."""
    if at is None:
        return {}
    try:
        held = json.loads(git.blob(top, at[1]).decode("utf-8-sig"))
    except (ValueError, GitError):
        return None
    if not isinstance(held, dict):
        return None
    scripts = held.get("scripts")
    steps = {k: scripts[k] for k in OWN_STEPS if k in scripts} if isinstance(scripts, dict) else {}
    return {**steps, **{f"/{k}": held[k] for k in _HOOKS_IN_PACKAGE if k in held}}


def _tells(git: Git, top: Path, have: str, want: str) -> Said | None:
    """What keeps the commits from being sent: something of the person's own that they would show to whoever
    reads them there, or a large file that would not arrive with them."""
    if git.weighs(top, have, want) > LARGE:
        return said("runs.waits_large")
    brought = git.brought(top, have, want)
    if apart := git.apart(top, want, brought):
        return said("runs.waits_apart", files=versions.in_words(apart))
    mail = git._run(["config", "user.email"], cwd=top).stdout.strip().lower()
    home = _home()
    for path, text in brought.items():
        shown = versions.shown(path) if path else said("runs.words_beside").code
        code = PurePosixPath(path.lower()).suffix in _CODE or not path
        if (path and versions.holds_key(path)) or holds_secret(text, code=code):
            return said("runs.waits_key", file=shown)
        if home.search(_slashed(f"{path}\n{text}")):
            return said("runs.waits_home", file=shown)
        if mail and mail in text.lower():
            return said("runs.waits_mail", file=shown)
    return None


def _slashed(text: str) -> str:
    """Text in which a path reads the same however it was written."""
    return re.sub(r"[\\/]+", "/", text).lower()


def _home() -> re.Pattern[str]:
    """This person's home folder, in a path of any writing, and as a name made of one."""
    parts = [p.lower() for p in Path.home().parts[1:]]
    ways = [re.escape(joint + joint.join(parts)) for joint in ("/-" if len(parts) > 1 else "/")]
    return re.compile(rf"(?:{'|'.join(ways)})(?![\w.])")

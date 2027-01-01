"""Every short order of what can happen to work that is sent and put in by the person's standing word
(`athena.runs.puts_in`), on the runs' world (`runs_orders_kit`): she looks, the way there is cut before or
after it arrived, another computer sends, the person signs, declines, commits, sends or takes the word back,
and the app dies between two writes. After each event the runs' own rules hold, and four more. The other
side is one branch in memory; `tests/test_puts_in_sent.py` has two real clones and a real one."""

from __future__ import annotations

import contextlib
import hashlib
import json
import subprocess
from collections.abc import Callable, Hashable, Iterable, Iterator, Mapping, Sequence
from dataclasses import replace
from functools import partial
from pathlib import Path
from typing import Any

import pytest

import runs_orders_kit as kit
from athena.openwork import store as openwork
from athena.runs import puts_in
from athena.runs.git import GitError, NotThere, Remote
from athena.runs.puts_in import PutsInHost
from athena.runs.service import _Ran
from athena.runs.store import Run
from git_stand_kit import StandGit, tree_id
from orders_kit import Broken, Found, explore, held, planted
from runs_orders_kit import THEIRS, RunsWorld, after, tokens

AT = "far.example/x"
WORD = {"since": "2030-01-01T00:00:00Z", "branch": "main", "push": True, "remote": AT}
TWO_WAITING = ("start g1", "end g1: in both", "start g2", "end g2: well")

ONCE = "a piece is put in once, here and there alike"
GROWS = "what is there is never taken away"
SETTLES = "nothing that was sent is left open by a look that reaches the other side"
UNASKED = "without the word nothing goes in or is sent"
TOGETHER = "pieces that went in as one end as one"
NOT_THEIRS = "a version of the person's is not sent"

LOST = "an answer that was lost"
ARRIVED = "sent, and not here"
LATE = "left out after it had arrived"
AGAIN = "built again by herself"
BOTH_THERE = "two pieces and another computer's version"


class SentGit(StandGit):
    """With one branch elsewhere. `way`: how far the next commands come."""

    def __init__(self, top: Path, files: Mapping[str, str]) -> None:
        super().__init__(top, files)
        self.far = self.known = self.refs["main"]
        self.way = "well"

    def save(self) -> Any:
        return super().save(), self.far, self.known

    def load(self, stood: Any) -> None:
        held_, self.far, self.known = stood
        super().load(held_)

    def _run(self, args: list[str], *, cwd: Path, copy: Any = None) -> Any:
        if args[0] == "config":  # nobody set anything
            return subprocess.CompletedProcess(args, 1, "", "")
        return super()._run(args, cwd=cwd, copy=copy)

    def remote_of(self, top: Path, branch: str) -> Remote | None:
        return Remote("origin", AT)

    def there(self, top: Path, remote: Remote, branch: str) -> str | None:
        return self.known

    def fetch(self, top: Path, remote: Remote, branch: str) -> str:
        if self.way == "cut":
            raise NotThere("away")
        self.known = self.far
        return self.known

    def push(self, top: Path, remote: Remote, branch: str, sha: str) -> None:
        self.before("it is sent")
        if self.way == "cut before it arrived":
            raise NotThere("away")
        if not self.holds(top, sha, self.far):
            raise NotThere("behind")
        self.far = sha
        self.before("she hears of it")
        if self.way == "cut after it arrived":
            raise NotThere("away")
        self.known = sha

    def forward(self, top: Path, sha: str) -> None:
        if not self.holds(top, sha, "HEAD"):
            raise GitError("not possible to fast-forward")
        self.before("the folder moves")
        self.refs[self.out] = sha

    def put_back(self, top: Path, sha: str) -> None:
        """Nothing is half written here: there are no files."""

    def weighs(self, top: Path, have: str, want: str) -> int:
        return 0

    def brought(self, top: Path, have: str, want: str) -> dict[str, str]:
        return {}


class SentWorld(RunsWorld):
    git: SentGit

    def __init__(
        self, folder: Path, patch: pytest.MonkeyPatch, *, person: Sequence[str] = ("commits",), **more: Any
    ) -> None:
        patch.setattr(kit, "StandGit", SentGit)
        patch.setattr(PutsInHost, "kick", lambda host: None)
        patch.setattr(puts_in, "PAUSES_MIN", (0,))
        rules = PutsInHost._rules

        def contained(host: PutsInHost, git: Any, top: Path, run: Run, word: Any, **how: Any) -> Any:
            """The agents here stand in no sandbox and nobody reads: that is `test_puts_in.py`'s."""
            seen = {**run.body, "sandboxed": True, "reading": "clean"}
            return rules(host, git, top, replace(run, body=seen), word, **how)

        patch.setattr(PutsInHost, "_rules", contained)
        super().__init__(folder, patch, person=person, stops=False, **more)
        openwork.keep_word(self.daemon, self.space, WORD)
        merge = self.git.merge

        def merging(top: Path, sha: str, message: str) -> None:
            """A signature may bring in the commit she had made of the piece: the piece is what went in."""
            merge(top, sha, message)
            sent = {json.loads(r.place["sent"])["sha"]: r.place["head"] for r in self.table().sent()}
            if self.now.merges and sha in sent:
                self.now.merges[-1] = (sent[sha], *self.now.merges[-1][1:])

        patch.setattr(self.git, "merge", merging)
        push = self.git.push

        def pushing(top: Path, remote: Remote, branch: str, sha: str) -> None:
            """What arrives there went in, and its checks have to have passed."""
            try:
                push(top, remote, branch, sha)
            finally:
                if self.git.far == sha:
                    was, head = self.git.commits[sha].parents
                    self.now.merges.append((head, was, sha))

        patch.setattr(self.git, "push", pushing)

    def _command(self, live: Any, cwd: Path) -> _Ran:
        ran = super()._command(live, cwd)
        return replace(ran, tests=True) if ran.ok else ran

    # --- what can happen -----------------------------------------------------------------------------

    def _actions(self) -> dict[str, Callable[[], None]]:
        out = super()._actions()
        for way in ("well", "cut", "cut before it arrived", "cut after it arrived"):
            out["she looks" if way == "well" else f"she looks, {way}"] = partial(self._looks, way)
        for sign, act in [(name, act) for name, act in out.items() if name.startswith("sign ")]:
            for way in ("cut", "cut before it arrived", "cut after it arrived"):
                out[f"{sign}, {way}"] = partial(self._signs, act, way)
        if THEIRS not in self.git.files(self.git.far):
            out["another computer sends"] = self._another
        if self.git.far != self.git.refs["main"] and self.git.holds(self.git.folder, "main", self.git.far):
            out["the person sends theirs"] = self._sends
        if self._word_given():
            out["the word is taken back"] = lambda: self.daemon.runs.putting.end(self.space)
        return out

    def _word_given(self) -> bool:
        """As it is written: a bug may stand in for what reads it."""
        rows = self.daemon.store.query("SELECT body FROM open_projects WHERE space_id = ?", (self.space,))
        return "puts_in" in json.loads(rows[0]["body"])

    def _looks(self, way: str) -> None:
        self.git.way = way
        try:
            self.daemon.runs.putting.look()
        finally:
            self.git.way = "well"

    def _signs(self, act: Callable[[], None], way: str) -> None:
        self.git.way = way
        try:
            act()
        finally:
            self.git.way = "well"

    def _another(self) -> None:
        self.git.far = self.git.commit_elsewhere(self.git.far, {THEIRS: "theirs\n"})

    def _sends(self) -> None:
        self.git.far = self.git.known = self.git.refs["main"]

    def do(self, event: str) -> None:
        git, was, main = self.git, self.git.far, self.git.refs["main"]
        asked = self._word_given() or self.table().sent()
        mine = kit.MINE in git.files("main") and kit.MINE not in git.files(git.far)
        super().do(event)
        for run in self.runs():  # it was sent before they said no, and that is what its run says
            last = self.table().get(run.place.get("went_with", ""))
            on_its_way = "sent" in run.place or (last is not None and "sent" in last.place)
            if run.body.get("reason_code", {}).get("code") == "runs.put_in_late" or on_its_way:
                self.by_hand |= {self._number(run.id)}
        if not git.holds(git.folder, git.far, was):
            raise Broken(GROWS, event)
        if event.startswith("she looks"):
            if not asked and (git.far, git.refs["main"]) != (was, main):
                raise Broken(UNASKED, event)
            if mine and kit.MINE in git.files(git.far):
                raise Broken(NOT_THEIRS, event)
        ahead = not git.holds(git.folder, git.far, "main")
        if event == "she looks" and not ahead and self.table().sent():
            raise Broken(SETTLES, str([run.place["sent"] for run in self.table().sent()]))

    # --- what must hold ------------------------------------------------------------------------------

    def check(self) -> None:
        super().check()
        there = self.git._inside(self.git.far) | self.git._inside(self.git.refs["main"])
        for run in self.runs():
            last = self.table().get(run.place.get("went_with", ""))
            if last is not None and last.status == "done" != run.status:
                raise Broken(TOGETHER, f"run {self._number(run.id)} is {run.status}")
            head, n = run.place.get("head"), self._number(run.id)
            brought = [s for s in there if self.git.commits[s].parents[1:] == (head,)]
            if len(brought) > 1:
                raise Broken(ONCE, f"run {n} was put in {len(brought)} times")
            if run.body.get("by_word") and n not in tokens(self.git.files(self.git.far)):
                raise Broken(kit.MERGED, f"run {n} went in by the word and is not there")

    def met(self) -> Iterable[str]:
        met = set(super().met())
        here, there = self.on_branch(), tokens(self.git.files(self.git.far))
        for run in self.runs():
            n = self._number(run.id)
            if "sent" in run.place:
                met.add(LOST)
                if n in there - here:
                    met.add(ARRIVED)
            if run.body.get("reason_code", {}).get("code") == "runs.put_in_late":
                met.add(LATE)
            if "again_by_her" in run.place:
                met.add(AGAIN)
        if len(there) > 1 and THEIRS in self.git.files(self.git.far):
            met.add(BOTH_THERE)
        return met

    def shape(self) -> Hashable:
        git = self.git

        def named(sha: str) -> str:
            held_ = git.commits[sha]
            under = [named(parent) for parent in held_.parents]
            return hashlib.sha1(repr((tree_id(held_.files), under)).encode()).hexdigest()

        rows = []
        for run in self.runs():
            sent, put = (json.loads(run.place.get(key, "{}")) for key in ("sent", "put"))
            rows.append(
                (
                    named(sent["sha"]) if sent else "",
                    put.get("held", False),
                    put.get("head") == run.place.get("head"),
                    "again_by_her" in run.place,
                    run.body.get("by_word", False),
                )
            )
        return super().shape(), named(git.far), named(git.known), rows, self._word_given()


World = Callable[..., SentWorld]


@pytest.fixture
def made(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[World]:
    with contextlib.ExitStack() as opened:

        def make(*events: str, **more: Any) -> SentWorld:
            patch = opened.enter_context(monkeypatch.context())
            one = SentWorld(tmp_path / f"world{id(patch)}", patch, **more)
            opened.callback(one.close)
            after(one, *events)
            return one

        yield make


def walk(world: SentWorld, depth: int) -> Found:
    found = explore(world, depth=depth)
    print(found, dict(found.reached))
    return found


def test_two_that_wait(made: World) -> None:
    held(walk(made(*TWO_WAITING, closes=False), 4), LOST, ARRIVED, LATE, BOTH_THERE, kit.CHECKS)


def _first_is_held(made: World, patch: pytest.MonkeyPatch, **more: Any) -> SentWorld:
    """Two that wait, something is held against the first, and read with the second it is settled."""
    from athena.runs import reading, whole

    def reads(host: PutsInHost, last: Run, under: list[Run], change: str) -> bool:
        whole.keep(last, under, reading.Whole("accept"))
        host._runs._table().save(last)
        return True

    patch.setattr(PutsInHost, "_reads", reads)
    world = made(*TWO_WAITING, **more)
    first = min(world.runs(), key=lambda run: run.started)
    first.body["objections"] = ["It is wrong."]
    world.table().save(first)
    return world


def test_two_that_go_in_as_one(made: World, monkeypatch: pytest.MonkeyPatch) -> None:
    held(walk(_first_is_held(made, monkeypatch, closes=False), 3), LOST, ARRIVED, BOTH_THERE)


def test_the_app_dies_while_two_go_in_as_one(made: World, monkeypatch: pytest.MonkeyPatch) -> None:
    held(walk(_first_is_held(made, monkeypatch, deaths=True), 1), ARRIVED)
    lost = _first_is_held(made, monkeypatch, deaths=True)
    after(lost, "she looks, cut after it arrived")
    held(walk(lost, 1), ARRIVED)


def test_the_app_dies_between_two_writes(made: World) -> None:
    held(walk(made("start g1", "end g1: well", goals=("g1",), deaths=True), 2), ARRIVED, kit.CHECKS)


def test_from_an_answer_that_was_lost(made: World) -> None:
    begun = ("start g1", "end g1: well", "she looks, cut after it arrived")
    held(walk(made(*begun, goals=("g1",), deaths=True), 2), ARRIVED, LATE)


def test_what_does_not_go_together_is_built_again_once(made: World) -> None:
    theirs = ("the person commits where both goals write", "the person sends theirs")
    begun = ("start g1", "end g1: in both", *theirs)
    held(walk(made(*begun, goals=("g1",), person=("both",), closes=False), 4), AGAIN, kit.CONFLICT)
    world = made(*begun, "she looks", goals=("g1",), person=("both",), closes=False)
    [first, again] = world.runs()
    assert (first.status, again.status) == ("stopped", "running")


# --- each rule, without what keeps it ---------------------------------------------------------------------


def _signs_beside(patch: pytest.MonkeyPatch) -> None:
    """A signature makes a merge of its own, whatever was sent."""

    def signed(host: PutsInHost, git: Any, top: Path, run: Run, card: Any, *more: str) -> None:
        git.merge(top, run.place["head"], more[-1])

    patch.setattr(PutsInHost, "sign", lambda host, card: None)
    patch.setattr(PutsInHost, "signed_in", signed)


def _over_theirs(patch: pytest.MonkeyPatch) -> None:
    """What the person has not sent is taken for no hindrance."""
    real = PutsInHost._forward

    def forward(host: PutsInHost, space: str, git: Any, top: Path, word: Any, there: str) -> Any:
        why = real(host, space, git, top, word, there)
        if why is not None and why.code["code"] == "runs.waits_ahead":
            git.known = git.refs["main"]
            return None
        return why

    patch.setattr(PutsInHost, "_forward", forward)


def _goes_on(patch: pytest.MonkeyPatch) -> None:
    """The word is looked for once and then taken for given."""
    patch.setattr(openwork, "with_word", lambda daemon: [s["id"] for s in daemon.spaces.list() if s["id"]])
    real = openwork.word
    patch.setattr(openwork, "word", lambda daemon, space: real(daemon, space) or WORD)


BUGS: list[tuple[Callable[[pytest.MonkeyPatch], None], tuple[str, ...], str]] = [
    (_signs_beside, ("start g1", "end g1: well", "she looks, cut after it arrived"), ONCE),
    (_over_theirs, ("start g1", "end g1: well", "the person commits"), NOT_THEIRS),
    (_goes_on, ("start g1", "end g1: well", "the word is taken back"), UNASKED),
]


@pytest.mark.parametrize(("bug", "begun", "rule"), BUGS, ids=lambda one: getattr(one, "__name__", ""))
def test_each_rule_is_broken_by_a_bug_meant_for_it(
    made: World, bug: Any, begun: tuple[str, ...], rule: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    world = made(goals=("g1",), closes=False)
    with monkeypatch.context() as patch:
        bug(patch)
        try:
            after(world, *begun)
        except Broken as e:
            assert e.rule == rule
            return
        planted(bug.__name__, lambda: walk(world, 2), rule)

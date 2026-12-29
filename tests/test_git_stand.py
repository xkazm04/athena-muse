"""`StandGit` answers as git does: one script of what a night comes to, put to both. What is compared is the
trees, by the id git gives them, which commit is inside which, and what is refused. Seeded: the same seed
plays the same script, and `ATHENA_GIT_STAND_SEEDS` ("40", "100-200") plays others."""

from __future__ import annotations

import os
import random
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, TypeVar

import pytest

from athena.runs import line
from athena.runs.agents import run_env
from athena.runs.git import Copy, Git, GitError, delete_tree
from athena.runs.store import Run
from git_stand_kit import StandGit, lines, merged_text, tree_id
from runs_kit import make_repo

T = TypeVar("T")

SEEDS = "3"
#: What one script does, and how many scripts are played at a time: starting git is all their time.
STEPS, AT_ONCE = 12, 4
GONE = "1" * 40
#: More lines beside a change than any file here has.
WHOLE = 1000
BOTH = "both.txt"

_clock = threading.local()


def seeds() -> list[int]:
    asked = os.environ.get("ATHENA_GIT_STAND_SEEDS", SEEDS)
    first, dash, last = asked.partition("-")
    return list(range(int(first), int(last) + 1)) if dash else list(range(int(first)))


def _sides(patch: str) -> dict[str, tuple[list[str], list[str]]]:
    """Of each file in a patch with the whole file beside it: its lines before and after."""
    out: dict[str, tuple[list[str], list[str]]] = {}
    for part in patch.split("diff --git ")[1:]:
        head, *rest = part.splitlines()
        first = next((n for n, line in enumerate(rest) if line.startswith("@@")), len(rest))
        told = [line for line in rest[first + 1 :] if line[:1] in ("+", "-", " ")]
        out[head] = [t[1:] for t in told if t[0] != "+"], [t[1:] for t in told if t[0] != "-"]
    return out


@dataclass
class Named:
    """One commit in both."""

    real: str
    stand: str


@dataclass
class Work:
    """A run's copy and branch in both, and the commit it started from."""

    branch: str
    real: Copy
    stand: Copy
    base: Named
    head: Named
    there: bool = True


@dataclass
class Pair:
    """The same repository twice, and one script played on both."""

    folder: Path
    seed: int
    known: list[Named] = field(default_factory=list)
    works: list[Work] = field(default_factory=list)
    told: list[str] = field(default_factory=list)

    def __post_init__(self) -> None:
        self.dice = random.Random(self.seed)
        self.top = make_repo(self.folder / "real")
        self.real = Git(self.folder / "no-hooks")
        held = {name: (self.top / name).read_text(encoding="utf-8") for name in ("README.md", "check.py")}
        self.stand = StandGit(self.folder / "stand", held)
        self.at = self.stand.folder
        self.wrote = 0
        self.known.append(Named(self.git("rev-parse", "HEAD"), self.stand.refs["main"]))
        self.commit({BOTH: lines("one", "two", "three", "four", "five"), "deep/er/own.txt": "x\n"})

    def git(self, *args: str) -> str:
        return self.real._out(list(args), cwd=self.top)

    # --- the two side by side ---

    def same(self, what: str, real: T, stand: T) -> T:
        assert real == stand, f"seed {self.seed}, {what}: git {real!r}, the stand-in {stand!r}" + self.story()
        return real

    def story(self) -> str:
        return "".join(f"\n  {n}. {step}" for n, step in enumerate(self.told, 1))

    def both(self, what: str, real: Callable[[], Any], stand: Callable[[], Any]) -> tuple[Any, Any] | None:
        """What each answers; None when both refuse."""
        out = []
        for ask in (real, stand):
            try:
                out.append(ask())
            except GitError:
                out.append(GitError)
        refused = self.same(f"{what} is refused", out[0] is GitError, out[1] is GitError)
        return None if refused else (out[0], out[1])

    def commits(self, what: str, real: str | None, stand: str | None) -> Named | None:
        """Two answers that name a commit: both or neither, with the same files, and the one that is known."""
        self.same(f"{what}: is there one", real is None, stand is None)
        if real is None or stand is None:
            return None
        real, tree = self.git("rev-parse", f"{real}^{{commit}}", f"{real}^{{tree}}").split()
        self.same(f"{what}: its files", tree, self.stand.tree(self.at, stand))
        for one in self.known:
            if real == one.real or stand == one.stand:
                self.same(what, (real == one.real, stand == one.stand), (True, True))
                return one
        self.known.append(now := Named(real, stand))
        return now

    def tip(self) -> Named:
        found = self.commits("the branch", "main", self.stand.refs["main"])
        assert found is not None
        return found

    # --- what happens ---

    def edit(self, held: dict[str, str]) -> dict[str, str]:
        """A line of one or two files put in, written anew or taken out; now and then a new file."""
        out = {}
        for path in self.dice.sample(
            [BOTH, "a.txt", "b.txt", "deep/er/own.txt"], self.dice.choice([1, 1, 2])
        ):
            now = held.get(path, "").splitlines()
            self.wrote += 1
            at = self.dice.randint(0, len(now))
            how = self.dice.choice(["in", "in", "in", "anew", "out"]) if now else "in"
            new = [] if how == "out" else [f"line {self.wrote}"]
            out[path] = lines([*now[:at], *new, *now[at + (how != "in") :]])
        return out

    def commit(self, files: dict[str, str], *, anew: bool = False) -> None:
        for path, text in files.items():
            (self.top / path).parent.mkdir(parents=True, exist_ok=True)
            (self.top / path).write_text(text, encoding="utf-8", newline="\n")
        self.git("add", "-A")
        self.git("commit", "-q", "--allow-empty", "-m", "theirs", *(["--amend"] if anew else []))
        self.stand.person_commits(files, anew=anew)
        self.tip()

    def commits_more(self) -> str:
        self.commit(self.edit(self.stand.files("HEAD")))
        return "the person commits"

    def commits_anew(self) -> str:
        if self.stand._before(self.stand.refs["main"]) and self.stand._single(self.stand.refs["main"]):
            self.commit(self.edit(self.stand.files("HEAD")), anew=True)
        return "the person writes the last commit anew"

    def starts(self) -> str:
        """A copy on the branch as it is, or on it with a waiting work in it."""
        start = self.tip()
        if self.works and self.dice.random() < 0.6:
            start = self.joins(start, self.dice.choice(self.works).head, both=False) or start
        n = len(self.works) + 1
        made = self.both(
            "a copy is made",
            lambda: self.real.add_copy(self.top, self.folder / "copies" / f"{n}", f"athena/{n}", start.real),
            lambda: self.stand.add_copy(
                self.at, self.folder / "stand-copies" / f"{n}", f"athena/{n}", start.stand
            ),
        )
        assert made is not None
        self.works.append(Work(f"athena/{n}", *made, base=start, head=start))
        self.edits(self.works[-1])
        return f"work {n} starts"

    def edits(self, work: Work) -> None:
        held = self.stand.files(work.head.stand)
        files = self.edit(held) if self.dice.random() < 0.9 else {}
        for path, text in files.items():
            (work.real.root / path).parent.mkdir(parents=True, exist_ok=True)
            (work.real.root / path).write_text(text, encoding="utf-8", newline="\n")
        self.stand.write(work.stand.root, files)
        staged = self.same(
            "something to commit",
            self.real.stage(work.real, [], self.folder),
            self.stand.stage(work.stand, [], self.folder),
        )
        if staged:
            self.real.commit(work.real, "work")
            self.stand.commit(work.stand, "work")
            self.moved(work)

    def moved(self, work: Work) -> None:
        now = self.commits(work.branch, self.real.tip(work.real), self.stand.tip(work.stand))
        assert now is not None
        work.head = now

    def works_on(self) -> str:
        if work := self.any_work(there=True):
            self.edits(work)
        return "a work goes on"

    def signs(self) -> str:
        if work := self.any_work():
            self.both(
                "the merge",
                lambda: self.real.merge(self.top, work.head.real, "merge"),
                lambda: self.stand.merge(self.at, work.head.stand, "merge"),
            )
        self.tip()
        return "a work is merged"

    def by_hand(self) -> str:
        """The person's own git: a squash, a cherry-pick, a rebase, a step back."""
        one, how = (
            self.dice.choice(self.known),
            self.dice.choice(["squash", "pick", "rebase", "rebase", "back"]),
        )
        if how == "squash":
            went = self.stand.person_squashes(one.stand)
            self.real._run(["merge", "--squash", one.real], cwd=self.top)
            done = self.real._run(["commit", "-q", "-m", "squashed"], cwd=self.top).returncode == 0
        elif how == "pick":
            if not self.stand._single(one.stand):
                return "nothing picked"
            went = self.stand.person_picks(one.stand)
            done = self.real._run(["cherry-pick", one.real], cwd=self.top).returncode == 0
            if not done:
                self.real._run(["cherry-pick", "--abort"], cwd=self.top)
        elif how == "rebase":
            went = self.stand.person_rebases(one.stand)
            done = self.real._run(["rebase", "-q", one.real], cwd=self.top).returncode == 0
            if not done:
                self.real._run(["rebase", "--abort"], cwd=self.top)
        else:
            self.stand.person_moves(one.stand)
            went = done = True
            self.git("reset", "-q", "--hard", one.real)
        self.same(f"the {how} goes", done, went)
        if not done:
            self.git("reset", "-q", "--hard")
        self.tip()
        return f"the person's {how}"

    def takes_off(self) -> str:
        """A work's own changes made on another commit, and its branch moved there."""
        if work := self.any_work():
            on = self.dice.choice(self.known)
            real, stand = self.run(work, real=True), self.run(work, real=False)
            told = "what is its own"
            found = self.both(
                told,
                lambda: line.alone(self.real, self.top, real, on.real),
                lambda: line.alone(self.stand, self.at, stand, on.stand),
            )
            if found is not None:
                self.same(told, *found)
                moved = self.commits(
                    "the work made again",
                    line.lifted(self.real, self.top, real, on.real, "again"),
                    line.lifted(self.stand, self.at, stand, on.stand, "again"),
                )
                if moved is not None:
                    self.moves(work, moved)
                    work.base = on
            self.same(
                "it would bring something back",
                line.brings_back(self.real, self.top, real, self.tip().real),
                line.brings_back(self.stand, self.at, stand, self.tip().stand),
            )
        return "a work is taken off another"

    def moves(self, work: Work, to: Named) -> None:
        if work.there:
            self.real.stand_on(work.real, to.real)
            self.stand.stand_on(work.stand, to.stand)
        self.both(  # refused for a branch that a copy stands on
            "the branch moves",
            lambda: self.real.move_branch(self.top, work.branch, to.real),
            lambda: self.stand.move_branch(self.at, work.branch, to.stand),
        )
        work.head = to

    def checks(self) -> str:
        """A copy of the branch with a work merged into it, as a signature makes one."""
        if work := self.any_work():
            tip = self.tip()
            real = self.real.add_look(self.top, self.folder / "copies" / "look", tip.real)
            stand = self.stand.add_look(self.at, self.folder / "stand-copies" / "look", tip.stand)
            self.same(
                "the work goes into the look",
                self.real.take_in(real, work.head.real, "look"),
                self.stand.take_in(stand, work.head.stand, "look"),
            )
            self.commits("the look", self.real.tip(real), self.stand.tip(stand))
            self.real.forget_copy(self.top, real.root)
            self.stand.forget_copy(self.at, stand.root)
            assert not real.root.exists() and not stand.root.exists()
        return "a merged result is looked at"

    def drops(self) -> str:
        """A copy goes, and its branch when there is nothing on it, or all the same."""
        if work := self.any_work(there=True):
            if self.dice.random() < 0.5:
                delete_tree(work.real.root)
                delete_tree(work.stand.root)
            self.both(  # while the copy is known git keeps its branch
                "the branch goes with its copy there",
                lambda: self.real.drop_empty_branch(self.top, work.branch, work.head.real),
                lambda: self.stand.drop_empty_branch(self.at, work.branch, work.head.stand),
            )
            self.real.forget_copy(self.top, work.real.root)
            self.stand.forget_copy(self.at, work.stand.root)
            work.there = False
            bases = [work.base] if self.dice.random() < 0.7 else [work.base, work.head]
            self.real.drop_empty_branch(self.top, work.branch, *(b.real for b in bases))
            self.stand.drop_empty_branch(self.at, work.branch, *(b.stand for b in bases))
            merged = self.dice.choice(
                [work.base, work.head]
            )  # the branch of merged work, or one with more on it
            self.real.drop_branch(self.top, work.branch, merged.real)
            self.stand.drop_branch(self.at, work.branch, merged.stand)
            self.both(
                "the branch is there",
                lambda: self.real.tip_of(self.top, work.branch),
                lambda: self.stand.tip_of(self.at, work.branch),
            )
        return "a copy goes"

    def any_work(self, there: bool | None = None) -> Work | None:
        can = [w for w in self.works if there is None or w.there == there]
        return self.dice.choice(can) if can else None

    def joins(self, ours: Named, theirs: Named, *, both: bool) -> Named | None:
        return self.commits(
            "the two together",
            self.real.joined(self.top, ours.real, theirs.real, "both", both=both),
            self.stand.joined(self.at, ours.stand, theirs.stand, "both", both=both),
        )

    def run(self, work: Work, *, real: bool) -> Run:
        """A work as a run's row holds it."""
        head, base = (work.head.real, work.base.real) if real else (work.head.stand, work.base.stand)
        place = {"head": head, "base": base, "tip": base, "base_branch": "main"}
        return Run(work.branch, "", "review", "", None, {"branch": work.branch}, place)

    # --- what is asked: two of these after each step ---

    def two(self) -> tuple[Named, Named]:
        return self.dice.choice(self.known), self.dice.choice([*self.known, Named(GONE, GONE)])

    def asks_what_both_hold(self) -> None:
        one, other = self.two()
        self.commits(
            "what both hold",
            self.real.common(self.top, one.real, other.real),
            self.stand.common(self.at, one.stand, other.stand),
        )

    def asks_if_inside(self) -> None:
        one, other = self.two()
        self.same(
            "one is inside the other",
            self.real.holds(self.top, one.real, other.real),
            self.stand.holds(self.at, one.stand, other.stand),
        )

    def asks_if_merged(self) -> None:
        one, other = self.two()
        self.same(
            "it is merged or gone",
            self.real.merged_or_gone(self.top, other.real, "main"),
            self.stand.merged_or_gone(self.at, other.stand, "main"),
        )
        self.same(
            "it is taken in",
            self.real.taken_in(self.top, one.real, other.real, "main"),
            self.stand.taken_in(self.at, one.stand, other.stand, "main"),
        )

    def asks_together(self) -> None:
        one, other = self.two()
        trees = self.both(
            "the merged tree",
            lambda: self.real.merged_tree(self.top, one.real, other.real),
            lambda: self.stand.merged_tree(self.at, one.stand, other.stand),
        )
        if trees is not None and self.same("the merged tree", *trees) is not None:
            self.same(
                "the files that differ",
                self.real.paths(self.top, one.real, trees[0], "--diff-filter=d"),
                self.stand.paths(self.at, one.stand, trees[1], "--diff-filter=d"),
            )
            self.joins(one, other, both=True)
        else:
            self.same(
                "the files in which the two meet",
                self.real.clash(self.top, one.real, other.real),
                self.stand.clash(self.at, one.stand, other.stand),
            )

    def asks_what_differs(self) -> None:
        one, other = self.dice.choice(self.known), self.dice.choice(self.known)
        found = [
            [git.places(top, a, b, file) for file in git.differing(top, a, b)]
            for git, top, a, b in (
                (self.real, self.top, one.real, other.real),
                (self.stand, self.at, one.stand, other.stand),
            )
        ]
        kept = [[(f.path, f.how, f.added, f.removed) for f in files] for files in found]
        self.same("the files that differ, and by how much", *kept)
        there = self.same(
            "the files of a commit",
            *(self.real.held(self.top, one.real), self.stand.held(self.at, one.stand)),
        )
        for _, sha, _ in there.values():
            self.same("what a file holds", self.real.blob(self.top, sha), self.stand.blob(self.at, sha))

    def asks_as_text(self) -> None:
        """What changed as a reader sees it. Which of two equal lines stayed is told in more ways than one, so
        what is compared is each file as it was and as it is, read out of the text."""
        one, other = self.dice.choice(self.known), self.dice.choice(self.known)
        self.same(
            "what changed, as text",
            _sides(self.real.patch(self.top, one.real, other.real, WHOLE)),
            _sides(self.stand.patch(self.at, one.stand, other.stand, WHOLE)),
        )

    def asks_a_tree_made(self) -> None:
        """Files of one commit put into another, and one taken out."""
        one, other = self.dice.choice(self.known), self.dice.choice(self.known)
        made = []
        path = self.dice.choice([BOTH, "a.txt", "README.md"])
        for git, top, onto, of in (
            (self.real, self.top, one.real, other.real),
            (self.stand, self.at, one.stand, other.stand),
        ):
            files: dict[str, tuple[str, str] | None] = {p: at[:2] for p, at in git.held(top, of).items()}
            made.append(git.tree_with(top, onto, {**files, path: None}))
        self.same("a tree made of two", made[0], made[1])

    def asks_how_much(self) -> None:
        one, other = self.dice.choice(self.known), self.dice.choice(self.known)
        self.same(
            "how much changed",
            self.real.changed(self.top, one.real, other.real),
            self.stand.changed(self.at, one.stand, other.stand),
        )

    def asks_a_copy(self) -> None:
        one = self.dice.choice(self.known)
        if work := self.any_work(there=True):
            made, stood = self.real.made(work.real), self.stand.made(work.stand)
            self.same("how many were made in a copy", len(made), len(stood))
            self.same(
                "the branch holds one made there",
                self.real.reached(self.top, "main", one.real, made),
                self.stand.reached(self.at, "main", one.stand, stood),
            )
            self.same(
                "the copy is on its branch",
                self.real.on_branch(work.real, work.branch, one.real),
                self.stand.on_branch(work.stand, work.branch, one.stand),
            )

    def play(self) -> None:
        moves = [self.commits_more, self.commits_anew, self.starts, self.starts, self.works_on, self.signs]
        moves += [self.signs, self.by_hand, self.by_hand, self.takes_off, self.checks, self.drops]
        asks = [self.asks_what_both_hold, self.asks_if_inside, self.asks_if_merged, self.asks_together]
        asks += [self.asks_as_text, self.asks_a_tree_made]
        asks += [self.asks_together, self.asks_what_differs, self.asks_how_much, self.asks_a_copy]
        for _ in range(STEPS):
            move = self.dice.choice(moves)
            self.told.append(move.__name__)  # told if it breaks in the middle
            self.told[-1] = move()
            for ask in self.dice.sample(asks, 2):
                ask()
        assert self.stand.unanswered == []


def test_the_same_script_comes_to_the_same_on_git_and_on_the_stand_in(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    env = run_env()

    def later() -> dict[str, str]:
        """Each commit a second after the last: which of two commits is the newer is asked of git's dates."""
        _clock.now = getattr(_clock, "now", 1_900_000_000) + 1
        when = f"@{_clock.now} +0000"
        return {**env, "GIT_COMMITTER_DATE": when, "GIT_AUTHOR_DATE": when}

    monkeypatch.setattr("athena.runs.git.run_env", later)
    make_repo(tmp_path / "first")  # the one the others are copies of, before several ask for it
    with ThreadPoolExecutor(AT_ONCE) as pool:
        for done in [pool.submit(Pair(tmp_path / str(n), n).play) for n in seeds()]:
            done.result()


def test_a_tree_has_gits_own_id() -> None:
    assert tree_id(()) == "4b825dc642cb6eb9a060e54bf8d69288fbee4904"


def test_changes_that_touch_are_a_conflict() -> None:
    was = lines("one", "two", "three", "four")
    one, two = was.replace("one", "1"), was.replace("two", "2")
    assert merged_text(was, one, two) is None
    assert merged_text(was, one, was.replace("three", "3")) == lines("1", "two", "3", "four")
    assert merged_text(was, one, one) == one


def test_what_it_was_not_taught_is_refused_by_name_and_kept(tmp_path: Path) -> None:
    stand = StandGit(tmp_path, {"a": "a\n"})
    with pytest.raises(NotImplementedError, match="git config"):
        stand.settings(tmp_path / "config")
    first = stand.refs["main"]
    stand.person_commits({"a": None, "b": "a\n"})
    with pytest.raises(NotImplementedError, match="renamed"):
        stand.changed(tmp_path, first, "HEAD")
    assert stand.unanswered == ["git config", "a count where a file may have been renamed"]


def test_it_comes_back_to_a_state_it_had(tmp_path: Path) -> None:
    stand = StandGit(tmp_path, {"a": "a\n"})
    held = stand.save()
    copy = stand.add_copy(tmp_path, tmp_path / "copy", "work", "main")
    stand.write(copy.root, {"b": "b\n"})
    assert stand.stage(copy, [], tmp_path)
    stand.commit(copy, "b")
    stand.merge(tmp_path, stand.tip(copy), "b")
    assert stand.files("main") == {"a": "a\n", "b": "b\n"}
    stand.load(held)
    assert stand.files("main") == {"a": "a\n"} and list(stand.refs) == ["main"]

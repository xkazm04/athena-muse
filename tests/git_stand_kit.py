"""Git in memory, for the tests that walk thousands of orders: `StandGit` answers in the place of
`athena.runs.git.Git` without starting a program.

It holds commits with their parents and files, the branches, the checkout and the working copies. A merge goes
by lines, as git's does: two changes that overlap or touch are a conflict. A tree's id is the one git gives
the same files. What `Git` makes of its own questions (`joined`, `merged_or_gone`, `holds`) is its own code
here too. A question it was not taught raises `NotImplementedError` with the command's name and is kept in
`unanswered`, since the runs' service lives on after an exception; nothing is guessed.
`tests/test_git_stand.py` puts the same script to git and to this.

What it does not have: files on disk (a working copy is an empty folder, so that what asks for the folder
finds it), changes of the person's that are not committed, files git does not track, submodules, links,
settings, names in two cases, setup. A copy's own changes are written with `write`."""

from __future__ import annotations

import difflib
import functools
import hashlib
import itertools
from collections.abc import Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any, NoReturn

from athena.contracts import RunChanged
from athena.runs.git import _MOVED, Copy, Git, GitError, Lines, delete_tree

#: A commit's or a tree's files, by path, in order.
Files = tuple[tuple[str, str], ...]
#: What a merge below another one leaves of a file that conflicts there. Git writes both sides into it.
_BOTH = "\0conflict"


@dataclass(frozen=True)
class Commit:
    n: int  # the order in which they were made: git's dates
    files: Files
    parents: tuple[str, ...]


@dataclass(frozen=True)
class Tree:
    """A working copy as git knows it."""

    gitdir: Path
    branch: str | None
    sha: str  # where it stands when it is on no branch
    files: Files
    staged: Files
    log: tuple[tuple[str, str], ...] = ()  # its HEAD's reflog, oldest first


@dataclass(frozen=True)
class Stood:
    """All that can change, to come back to. Commits are only ever added."""

    refs: dict[str, str]
    head: str
    copies: dict[Path, Tree]


def files_of(held: Mapping[str, str]) -> Files:
    return tuple(sorted(held.items()))


@functools.cache
def tree_id(files: Files) -> str:
    """Git's own id of a tree with these files."""

    def named(kind: str, body: bytes) -> bytes:
        return hashlib.sha1(f"{kind} {len(body)}\0".encode() + body).digest()

    entries: dict[str, bytes] = {}
    for top, inside in itertools.groupby(files, lambda one: one[0].partition("/")[0]):
        held = list(inside)
        if held[0][0] == top:
            entries[top] = b"100644 " + top.encode() + b"\0" + named("blob", held[0][1].encode())
        else:
            below = tuple((path.partition("/")[2], text) for path, text in held)
            entries[top + "/"] = b"40000 " + top.encode() + b"\0" + bytes.fromhex(tree_id(below))
    return named("tree", b"".join(entries[name] for name in sorted(entries))).hex()


def _hunks(old: Sequence[str], new: Sequence[str]) -> list[tuple[int, int, int, int]]:
    same = difflib.SequenceMatcher(None, old, new, autojunk=False)
    return [(i1, i2, j1, j2) for tag, i1, i2, j1, j2 in same.get_opcodes() if tag != "equal"]


@functools.cache
def merged_text(base: str, ours: str, theirs: str) -> str | None:
    """The file with the changes of both, None when two of them overlap or touch and are not the same."""
    lines = [text.splitlines(keepends=True) for text in (base, ours, theirs)]
    was, sides = lines[0], lines[1:]
    left = [_hunks(was, side) for side in sides]
    shift = [0, 0]  # how much longer each side is than the base, up to here
    out: list[str] = []
    at = 0
    while left[0] or left[1]:
        first = min((n for n in (0, 1) if left[n]), key=lambda n: left[n][0][:2])
        start, end = left[first][0][:2]
        mine: tuple[list[Any], list[Any]] = ([], [])
        while True:  # every change of either side that meets what was gathered
            found = next((n for n in (0, 1) if left[n] and left[n][0][0] <= end), None)
            if found is None:
                break
            mine[found].append(left[found].pop(0))
            end = max(end, mine[found][-1][1])
        out += was[at:start]
        texts = []
        for n in (0, 1):
            grew = sum((j2 - j1) - (i2 - i1) for i1, i2, j1, j2 in mine[n])
            texts.append(sides[n][start + shift[n] : end + shift[n] + grew])
            shift[n] += grew
        if mine[0] and mine[1] and texts[0] != texts[1]:
            return None
        out += texts[0] if mine[0] else texts[1]
        at = end
    return "".join([*out, *was[at:]])


@functools.cache
def _patch(old: Files, new: Files) -> tuple[Any, ...]:
    """What a commit changes, as git compares two of them: each file's lines with three around each change,
    spaces and line numbers left out."""
    was, now = dict(old), dict(new)
    out: list[Any] = []
    for path in sorted({*was, *now}):
        if was.get(path) != now.get(path):
            a, b = (held.get(path, "").splitlines(keepends=True) for held in (was, now))
            lines = [ln for ln in list(difflib.unified_diff(a, b))[2:] if not ln.startswith("@@")]
            out.append((path, path in was, path in now, tuple("".join(ln.split()) for ln in lines)))
    return tuple(out)


class StandGit(Git):
    def __init__(self, top: Path, files: Mapping[str, str], branch: str = "main") -> None:
        """A repository at `top` with one commit of `files`."""
        super().__init__(top / "no-hooks")
        self.folder = top.resolve()
        (self.folder / ".git").mkdir(parents=True, exist_ok=True)
        self._made = itertools.count(1)
        self.commits: dict[str, Commit] = {}
        self.trees: dict[str, Files] = {}
        self.refs: dict[str, str] = {}
        self.out = branch  # the branch checked out
        self.copies: dict[Path, Tree] = {}
        self.blobs: dict[str, bytes] = {}
        self.unanswered: list[str] = []
        #: Called with a few words before anything in the repository changes: a test's process may die here.
        self.before: Callable[[str], None] = lambda what: None
        self.refs[branch] = self._new(files_of(files), ())

    # --- what a test asks and does -------------------------------------------------------------------

    def save(self) -> Stood:
        return Stood(dict(self.refs), self.out, dict(self.copies))

    def load(self, stood: Stood) -> None:
        self.refs, self.out, self.copies = dict(stood.refs), stood.head, dict(stood.copies)

    def files(self, ref: str) -> dict[str, str]:
        """The files of a commit, a branch or a tree."""
        return dict(self._files(ref))

    def write(self, root: Path, files: Mapping[str, str | None]) -> None:
        """Files written in a working copy, or taken away (None)."""
        copy = self._copy(root)
        self.copies[self._key(root)] = replace(copy, files=_with(copy.files, files))

    def person_commits(self, files: Mapping[str, str | None], *, anew: bool = False) -> None:
        """A commit on the branch that is checked out; `anew` puts it in the last one's place."""
        tip = self.refs[self.out]
        held = _with(self.commits[tip].files, files)
        self.refs[self.out] = self._new(held, self.commits[tip].parents if anew else (tip,))

    def commit_elsewhere(self, at: str, files: Mapping[str, str | None]) -> str:
        """A commit on `at` that no branch here holds: what a fetch brings."""
        sha = self._sha(at)
        return self._new(_with(self.commits[sha].files, files), (sha,))

    def person_moves(self, sha: str) -> None:
        """`git reset --hard`."""
        self.refs[self.out] = self._sha(sha)

    def person_picks(self, sha: str) -> bool:
        """`git cherry-pick`; False, and nothing changed, when it conflicts or changes nothing here."""
        now = self._picked(self.refs[self.out], self._sha(sha))
        if now is None or now == self.refs[self.out]:
            return False
        self.refs[self.out] = now
        return True

    def person_squashes(self, sha: str) -> bool:
        """`git merge --squash` and a commit of it; False as `person_picks`."""
        tip = self.refs[self.out]
        files = self._together(tip, self._sha(sha))
        if files is None or files == self.commits[tip].files:
            return False
        self.refs[self.out] = self._new(files, (tip,))
        return True

    def person_rebases(self, onto: str) -> bool:
        """`git rebase`: the branch's own commits, no merge among them, made again on `onto`, less those it
        has already. False, and nothing changed, when one conflicts."""
        tip, new = self.refs[self.out], self._sha(onto)
        inside = self._inside(new)
        own = self._inside(tip) - inside
        if new in self._inside(tip) and all(len(self.commits[sha].parents) == 1 for sha in own):
            return True  # it stands there already
        there = {self._change(sha) for sha in inside - self._inside(tip) if self._single(sha)}
        for sha in self._oldest_first(tip, own):
            if not self._single(sha) or self._change(sha) in there:
                continue
            if self.commits[sha].parents == (new,):
                new = sha
                continue
            now = self._picked(new, sha)
            if now is None:
                return False
            new = now
        self.refs[self.out] = new
        return True

    # --- how it works --------------------------------------------------------------------------------

    def _run(self, args: list[str], *, cwd: Path, copy: Copy | None = None) -> NoReturn:
        self._cannot(f"git {args[0]}")

    def _cannot(self, what: str) -> NoReturn:
        self.unanswered.append(what)
        raise NotImplementedError(what)

    def _new(self, files: Files, parents: tuple[str, ...]) -> str:
        n = next(self._made)
        sha = hashlib.sha1(f"{n} {tree_id(files)} {parents}".encode()).hexdigest()
        self.commits[sha] = Commit(n, files, parents)
        self.trees[tree_id(files)] = files
        return sha

    def _find(self, ref: str) -> str | None:
        """The commit a name stands for."""
        ref = ref.removesuffix("^{commit}")
        if ref == "HEAD":
            return self.refs.get(self.out)
        if ref in self.commits:
            return ref
        return self.refs.get(ref.removeprefix("refs/heads/"))

    def _sha(self, ref: str) -> str:
        if (sha := self._find(ref)) is None:
            raise GitError(f"ambiguous argument '{ref}'")
        return sha

    def _files(self, ref: str) -> Files:
        return self.trees[ref] if ref in self.trees else self.commits[self._sha(ref)].files

    def _inside(self, sha: str) -> frozenset[str]:
        """A commit and all that is under it."""
        found = {sha}
        left = [sha]
        while left:
            for parent in self.commits[left.pop()].parents:
                if parent not in found:
                    found.add(parent)
                    left.append(parent)
        return frozenset(found)

    def _bases(self, one: str, other: str) -> list[str]:
        """The commits inside both that no other such commit holds, the last made first."""
        both = self._inside(one) & self._inside(other)
        under = {p for sha in both for p in self._inside(sha) if p != sha}
        return sorted(both - under, key=lambda sha: -self.commits[sha].n)

    def _single(self, sha: str) -> bool:
        return len(self.commits[sha].parents) < 2

    def _before(self, sha: str) -> Files:
        parents = self.commits[sha].parents
        return self.commits[parents[0]].files if parents else ()

    def _change(self, sha: str) -> tuple[Any, ...]:
        return _patch(self._before(sha), self.commits[sha].files)

    def _oldest_first(self, tip: str, among: Collection[str]) -> list[str]:
        """`among` from the oldest up, each line of work together (`rev-list --topo-order --reverse`)."""
        children = {sha: 0 for sha in among}
        for sha in among:
            for parent in self.commits[sha].parents:
                if parent in children:
                    children[parent] += 1
        out: list[str] = []
        ready = [tip] if tip in children else []
        while ready:
            out.append(sha := ready.pop())
            for parent in self.commits[sha].parents:
                if parent in children:
                    children[parent] -= 1
                    if children[parent] == 0:
                        ready.append(parent)
        return out[::-1]

    def _three(
        self, base: Files, ours: Files, theirs: Files, *, below: bool = False, met: list[str] | None = None
    ) -> Files | None:
        """A merge file by file. `below`: of what two commits have in common, where a conflict is written
        into the file and matters only if the merge above looks at it. `met` is given every file in which the
        two meet."""
        was, one, other = dict(base), dict(ours), dict(theirs)
        for side in (one, other):
            if _renamed(was, side):
                self._cannot("a merge where a file may have been renamed")
        out: dict[str, str] = {}
        for path in sorted({*was, *one, *other}):
            b, o, t = was.get(path), one.get(path), other.get(path)
            if o == t or b == t:
                now = o
            elif b == o:
                now = t
            elif _BOTH in (b, o, t):
                self._cannot("a merge of what conflicts in what both have")
            else:
                now = None if o is None or t is None else merged_text(b or "", o, t)
                if now is None:
                    if met is not None:
                        met.append(path)
                        continue
                    if not below:
                        return None
                    now = _BOTH
            if now is not None:
                out[path] = now
        return files_of(out)

    def _common(self, bases: Sequence[str]) -> Files:
        """What two commits are compared with: the one they grew from, or all such ones merged."""
        if not bases:
            self._cannot("a merge of two histories with nothing in common")
        at = bases[-1]
        for one in reversed(bases[:-1]):
            files = self._three(
                self._common(self._bases(at, one)),
                self.commits[at].files,
                self.commits[one].files,
                below=True,
            )
            assert files is not None
            at = self._new(files, (at, one))
        return self.commits[at].files

    def _together(self, ours: str, theirs: str) -> Files | None:
        base = self._common(self._bases(ours, theirs))
        return self._three(base, self.commits[ours].files, self.commits[theirs].files)

    def _picked(self, at: str, sha: str) -> str | None:
        """A commit's change made on `at`: a new commit, `at` when it is there already, None on a conflict."""
        if not self._single(sha):
            self._cannot("a cherry-pick of a merge")
        files = self._three(self._before(sha), self.commits[at].files, self.commits[sha].files)
        if files is None:
            return None
        if files == self.commits[at].files and self._before(sha) != self.commits[sha].files:
            return at
        return self._new(files, (at,))

    @staticmethod
    def _key(root: Path) -> Path:
        return Path(root)

    def _copy(self, root: Path) -> Tree:
        try:
            return self.copies[self._key(root)]
        except KeyError:
            raise GitError(f"not a git repository: '{root}'") from None

    def _at(self, copy: Tree) -> str:
        return copy.sha if copy.branch is None else self.refs[copy.branch]

    def _stand(self, root: Path, sha: str, why: str, *, clean: bool = True) -> None:
        """A copy's HEAD moves to `sha`, its branch with it, and says so in its log."""
        copy = self._copy(root)
        if copy.branch is not None:
            self.refs[copy.branch] = sha
        files = self.commits[sha].files
        self.copies[self._key(root)] = replace(
            copy,
            sha=sha,
            files=files if clean else copy.files,
            staged=files,
            log=(*copy.log, (sha, why)),
        )

    def _is_out(self, branch: str) -> bool:
        return branch == self.out or any(copy.branch == branch for copy in self.copies.values())

    # --- what `Git` is asked: the checkout -----------------------------------------------------------

    def top(self, folder: Path) -> Path:
        if not folder.resolve().is_relative_to(self.folder):
            raise GitError("not a git repository")
        return self.folder

    def where(self, folder: Path) -> tuple[Path, str, str | None]:
        return (self.top(folder), *self.head(folder))

    def head(self, top: Path) -> tuple[str, str | None]:
        return self.refs[self.out], self.out

    def add_copy(self, top: Path, at: Path, branch: str, base: str) -> Copy:
        sha = self._sha(base)
        if branch in self.refs:
            raise GitError(f"a branch named '{branch}' already exists")
        self.before("a copy is made")
        copy = self._add(at, branch, sha)
        self.refs[branch] = sha
        return copy

    def add_look(self, top: Path, at: Path, base: str) -> Copy:
        sha = self._sha(base)
        self.before("a copy to check in is made")
        return self._add(at, None, sha)

    def _add(self, at: Path, branch: str | None, sha: str) -> Copy:
        if self._key(at) in self.copies or at.exists():
            raise GitError(f"'{at}' already exists")
        at.mkdir(parents=True)
        gitdir = self.folder / ".git" / "worktrees" / at.name
        files = self.commits[sha].files
        log = ((sha, ""), *(((sha, "reset: moving to HEAD"),) if branch else ()))
        self.copies[self._key(at)] = Tree(gitdir, branch, sha, files, files, log)
        return Copy(at, gitdir)

    def has(self, top: Path, sha: str) -> bool:
        return self._find(sha) is not None

    def common(self, top: Path, one: str, other: str) -> str | None:
        ours, theirs = self._find(one), self._find(other)
        return next(iter(self._bases(ours, theirs)), None) if ours and theirs else None

    def tip_of(self, top: Path, branch: str) -> str:
        return self._sha(f"refs/heads/{branch}")

    def _asked(self, top: Path, ref: str, sha: str) -> int:
        inside, whole = self._find(sha), self._find(ref)
        if inside is None or whole is None:
            return 128
        return 0 if inside in self._inside(whole) else 1

    def taken_in(self, top: Path, base: str, head: str, branch: str) -> bool:
        limit, own, there = self._find(base), self._find(head), self.refs.get(branch)
        if limit is None or own is None or there is None:
            return False
        left = self._inside(own) - self._inside(there) - self._inside(limit)
        theirs = {self._change(s) for s in self._inside(there) - self._inside(own) if self._single(s)}
        return all(self._change(sha) in theirs for sha in left if self._single(sha))

    def reached(self, top: Path, branch: str, base: str, shas: list[str]) -> bool:
        return any(self.merged(top, sha, branch) and not self._holds(top, base, sha) for sha in shas)

    def unclean(self, top: Path) -> str | None:
        return None

    def paths(self, top: Path, old: str, new: str, *only: str) -> list[str]:
        if only not in ((), ("--diff-filter=d",)):
            self._cannot(f"git diff {only}")
        was, now = self.files(old), self.files(new)
        return [p for p in sorted({*was, *now}) if was.get(p) != now.get(p) and (p in now or not only)]

    def tree(self, top: Path, ref: str) -> str:
        return tree_id(self._files(ref))

    def merged_tree(self, top: Path, ours: str, theirs: str, base: str | None = None) -> str | None:
        one, other = self._find(ours), self._find(theirs)
        if base is not None:
            one = self._new(self.commits[self._sha(ours)].files, (self._sha(base),))
        # of a commit that is not there git says what it says of a conflict
        files = self._together(one, other) if one and other else None
        if files is None:
            return None
        self.trees[tree_id(files)] = files
        return tree_id(files)

    def clash(self, top: Path, ours: str, theirs: str, base: str | None = None) -> list[str]:
        one, other = self._find(ours), self._find(theirs)
        if one is None or other is None:
            return []  # git answers as it does to a conflict, and names no file
        if base is not None:
            one = self._new(self.commits[one].files, (self._sha(base),))
        met: list[str] = []
        common = self._common(self._bases(one, other))
        self._three(common, self.commits[one].files, self.commits[other].files, met=met)
        return met

    def held(self, top: Path, ref: str) -> dict[str, tuple[str, str, int]]:
        out = {}
        for path, text in self._files(ref):
            data = text.encode()
            sha = hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
            self.blobs[sha] = data
            out[path] = ("100644", sha, len(data))
        return out

    def blob(self, top: Path, sha: str) -> bytes:
        return self.blobs[sha]

    def differing(self, top: Path, old: str, new: str | None, only: list[str] | None = None) -> list[Lines]:
        if new is None:
            self._cannot("git diff with what is on disk")
        was, now = self.files(old), self.files(new)
        out = []
        for path in self.paths(top, old, new):
            if only and path not in only:
                continue
            how = "A" if path not in was else "D" if path not in now else "M"
            hunks = _hunks(*(held.get(path, "").splitlines(keepends=True) for held in (was, now)))
            added, removed = sum(h[3] - h[2] for h in hunks), sum(h[1] - h[0] for h in hunks)
            out.append(Lines(path, how, added, removed))
        return out

    def places(self, top: Path, old: str, new: str | None, one: Lines) -> Lines:
        if new is None:
            self._cannot("git diff with what is on disk")
        was, now = (self.files(ref).get(one.path, "").splitlines(keepends=True) for ref in (old, new))
        parts = []
        for i1, i2, j1, j2 in _hunks(was, now):
            gone, came = (tuple(text.rstrip("\r\n") for text in side) for side in (was[i1:i2], now[j1:j2]))
            parts.append(
                (j1 + 1 if came else j1, gone, came)
            )  # where only lines went git names the one before
        return replace(one, parts=tuple(parts))

    def patch(self, top: Path, old: str, new: str, around: int = 8) -> str:
        was, now = self.files(old), self.files(new)
        out = []
        for path in self.paths(top, old, new):
            a, b = (held.get(path, "").splitlines(keepends=True) for held in (was, now))
            out.append(f"diff --git a/{path} b/{path}\n")
            out += difflib.unified_diff(a, b, f"a/{path}", f"b/{path}", n=around)
        return "".join(out).strip()

    def tree_with(self, top: Path, ref: str, files: dict[str, tuple[str, str] | None]) -> str:
        now = _with(
            self._files(ref), {p: self.blobs[at[1]].decode() if at else None for p, at in files.items()}
        )
        self.trees[tree_id(now)] = now
        return tree_id(now)

    def commit_of(self, top: Path, tree: str, parents: list[str], message: str) -> str:
        return self._new(self._files(tree), tuple(dict.fromkeys(self._sha(p) for p in parents)))

    def in_the_way(self, top: Path, paths: list[str]) -> list[str]:
        return []

    def merge(self, top: Path, sha: str, message: str) -> None:
        tip, new = self.refs[self.out], self._sha(sha)
        if new in self._inside(tip):
            return
        files = self._together(tip, new)
        if files is None:
            raise GitError("Automatic merge failed; fix conflicts and then commit the result.")
        self.before(f"{self.out} holds the work")
        self.refs[self.out] = self._new(files, (tip, new))

    def take_in(self, copy: Copy, sha: str, message: str) -> bool:
        at, new = self._at(self._copy(copy.root)), self._sha(sha)
        if new in self._inside(at):
            return True
        if at in self._inside(new):
            self._stand(copy.root, new, f"merge {sha}: Fast-forward")
            return True
        files = self._together(at, new)
        if files is None:
            return False
        self._stand(copy.root, self._new(files, (at, new)), f"merge {sha}: Merge made by the 'ort' strategy.")
        return True

    def forget_copy(self, top: Path, root: Path) -> None:
        if self._key(root) in self.copies:
            self.before("a copy is forgotten")
            delete_tree(root)
            del self.copies[self._key(root)]

    def drop_empty_branch(self, top: Path, branch: str, *bases: str) -> None:
        if self.refs.get(branch) in bases and not self._is_out(branch):
            self.before("an empty branch goes")
            del self.refs[branch]

    def drop_branch(self, top: Path, branch: str, sha: str) -> None:
        if self.refs.get(branch) == self._find(sha) is not None:
            self.before("the branch of merged work goes")
            del self.refs[branch]

    # --- what `Git` is asked: a working copy ---------------------------------------------------------

    def on_branch(self, copy: Copy, branch: str, base: str) -> bool:
        held = self._copy(copy.root)
        return held.branch == branch and self._holds(copy.root, self._at(held), base)

    def stage(self, copy: Copy, leave: list[str], scratch: Path) -> bool:
        if leave:
            self._cannot("git add with files left out")
        held = self._copy(copy.root)
        self.copies[self._key(copy.root)] = replace(held, staged=held.files)
        return held.files != self.commits[self._at(held)].files

    def commit(self, copy: Copy, message: str) -> None:
        held = self._copy(copy.root)
        at = self._at(held)
        if held.staged == self.commits[at].files:
            raise GitError("nothing to commit")
        self.before("the work is committed")
        self._stand(copy.root, self._new(held.staged, (at,)), "commit: work", clean=False)

    def tip(self, copy: Copy) -> str:
        return self._at(self._copy(copy.root))

    def stand_on(self, copy: Copy, sha: str) -> None:
        new = self._sha(sha)
        self.before("a run's branch moves")
        self._stand(copy.root, new, f"reset: moving to {sha}")

    def move_branch(self, top: Path, branch: str, sha: str) -> None:
        new = self._sha(sha)
        if self._is_out(branch):
            raise GitError(f"cannot force update the branch '{branch}' used by worktree")
        self.before("a run's branch moves")
        self.refs[branch] = new

    def made(self, copy: Copy) -> list[str]:
        return [
            sha
            for sha, what in reversed(self._copy(copy.root).log)
            if not what.startswith(_MOVED) and not what.endswith(": Fast-forward")
        ]

    def changed(self, at: Copy | Path, base: str, head: str) -> tuple[RunChanged, dict[str, str]]:
        was, now = self.files(base), self.files(head)
        if _renamed(was, now):
            self._cannot("a count where a file may have been renamed")
        paths = self.paths(self.folder, base, head)
        added = removed = 0
        for path in paths:
            old, new = (held.get(path, "").splitlines(keepends=True) for held in (was, now))
            for i1, i2, j1, j2 in _hunks(old, new):
                added, removed = added + j2 - j1, removed + i2 - i1
        gone = {path: "" for path in paths if path not in now}
        return {"files": len(paths), "added": added, "removed": removed}, gone


def _renamed(was: Mapping[str, str], now: Mapping[str, str]) -> bool:
    """Whether git could take a new file for one that is gone: it does by the lines the two have in common."""
    gone = {line for path in was.keys() - now.keys() for line in was[path].splitlines()}
    return any(line in gone for path in now.keys() - was.keys() for line in now[path].splitlines())


def _with(files: Files, more: Mapping[str, str | None]) -> Files:
    held: dict[str, str | None] = {**dict(files), **more}
    return files_of({path: text for path, text in held.items() if text is not None})


def lines(*of: Iterable[str] | str) -> str:
    """A file of these lines."""
    return "".join(f"{line}\n" for one in of for line in ([one] if isinstance(one, str) else one))

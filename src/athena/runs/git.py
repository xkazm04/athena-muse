"""Git, as a run uses it: a working copy on a branch of its own, the work committed there and counted, and
merged only into a clean checkout.

It also starts the repository of an idea's folder (`begin`, ADR 0104).

No hook runs: the checks are what a run must pass, and a hook in the working copy would run what the agent
wrote with the person's rights. In a working copy the repository is named outright (`--git-dir`), so a `.git`
file the agent rewrote points git nowhere else.

Only `fetch` and `push` leave this computer, to the one address a branch is sent to, and only
`athena.runs.puts_in` calls them (ADR 0213). They ask nobody: a sign-in that is missing is an answer."""

from __future__ import annotations

import codecs
import contextlib
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any, Literal, overload
from urllib.parse import urlsplit

from athena import clock
from athena.contracts import RunChanged
from athena.openwork.reader import redact
from athena.runs.agents import run_env, set_in

GIT_TIMEOUT_S = 120.0
#: Who commits when this computer's git names nobody.
FALLBACK_NAME, FALLBACK_EMAIL = "Athena", "athena@localhost"
_FALLBACK = ["-c", f"user.name={FALLBACK_NAME}", "-c", f"user.email={FALLBACK_EMAIL}"]
#: What a reflog says of a HEAD that moved to a commit already there, not one made where it is.
_MOVED = ("checkout:", "reset:", "rebase (start)", "rebase (finish)", "rebase (abort)")
#: The commit checked out, then its branch (`HEAD` when none is), a line each.
_HEAD = ("HEAD^{commit}", "--abbrev-ref=loose", "HEAD")
#: What git keeps in its folder while a merge or rebase is under way.
_UNDER_WAY = ("MERGE_HEAD", "rebase-merge", "rebase-apply", "CHERRY_PICK_HEAD")
#: Where a place that differs starts, as `git diff -U0` heads it: its line in the newer file.
#: What programs keep for themselves beside the work, in projects whose .gitignore does not name it: a swarm's
#: chapter once held 534 files of Node's, since a tool in the sandbox had its temporary folder in the copy.
_STORES = frozenset(
    {"node-compile-cache", "node_modules", "__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache"}
    | {".nyc_output", ".turbo", ".parcel-cache", ".eslintcache", ".DS_Store", "Thumbs.db"}
)
#: Nobody is asked, by git or by a filter of the person's that fetches a large file as it is written (LFS): no
#: window opens and no line waits to be typed into.
_ASKS_NOBODY = (
    ("GIT_TERMINAL_PROMPT", "0"),
    ("GCM_INTERACTIVE", "never"),
    ("GIT_ASKPASS", ""),
    ("SSH_ASKPASS_REQUIRE", "never"),
)
#: What git may use on its way to where a branch is sent. `LC_ALL`: its complaints are read by rule.
_ONLINE = (("GIT_ALLOW_PROTOCOL", "file:https:ssh"), ("LC_ALL", "C"))
#: The lines of a file that only stands for a large one kept elsewhere (git LFS), new and as it changes.
_POINTER = re.compile(r"^(?:version https://git-lfs\.github\.com/spec/v1|oid sha256:[0-9a-f]{64})\s*$", re.M)
_SIGN_IN = re.compile(
    r"authentication failed|could not read (username|password)|terminal prompts disabled|permission denied"
    r"|repository not found|host key verification failed|user interactivity|error: 40[13]\b|access denied",
    re.I,
)
#: A refusal that only says somebody else was there first.
_BEHIND = re.compile(
    r"\[rejected\]|\[remote rejected\].*(cannot lock ref|failed to update ref|incorrect old value)", re.I
)
_REFUSED = re.compile(r"\[remote rejected\](?: \((.*)\))?")
#: `user@host:path`, as ssh takes an address; one letter before the colon is a drive.
_SCP = re.compile(r"^(?:[^@/\\]+@)?([^:/\\@]{2,}):(?!//)(.+)$")
_PLACE = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@")


class GitError(Exception):
    """A git command that did not go: its first line of complaint."""


class LinkedFolder(GitError):
    """A folder of a working copy that is a link to somewhere else."""

    def __init__(self, path: str) -> None:
        super().__init__("a folder of the working copy is a link")
        self.path = path


#: Why a branch was not fetched or sent: `behind`, somebody else was there first; `sign_in`, this computer is
#: not let in; `refused`, the other side says no (`why`, its words); `missing`, it has no such branch; `away`,
#: it was not reached, or the answer did not come back, so what was sent may have arrived.
AwayHow = Literal["behind", "sign_in", "refused", "missing", "away"]


class NotThere(GitError):
    """The place a branch is sent to did not do what was asked."""

    def __init__(self, how: AwayHow, why: str = "") -> None:
        super().__init__(f"the remote branch: {how}")
        self.how: AwayHow = how
        self.why = why


@dataclass(frozen=True)
class Remote:
    """Where a branch is sent: git's name for it, and its address with nothing secret in it."""

    name: str
    address: str


@dataclass(frozen=True)
class Entry:
    """One commit of a branch's own line: what a person reads as a version of the folder."""

    sha: str
    at: str  # ISO 8601, in the zone it was made in
    subject: str
    mark: str  # what Athena wrote on it about itself (`athena.openwork.versions`), "" when she did not


@dataclass(frozen=True)
class Lines:
    """What differs in one file: its name, what became of it (A, D, M), the lines added and removed (None: no
    text), and each place as its line, what was there and what is."""

    path: str
    how: str
    added: int | None
    removed: int | None
    parts: tuple[tuple[int, tuple[str, ...], tuple[str, ...]], ...] = ()


@dataclass(frozen=True)
class Copy:
    """A working copy: its folder, and the folder git keeps about it inside the repository."""

    root: Path
    gitdir: Path


class Git:
    def __init__(self, no_hooks: Path, timeout: float = GIT_TIMEOUT_S, *, online: bool = False) -> None:
        """`no_hooks` is a folder that does not exist: where hooks are looked for."""
        self._no_hooks = no_hooks
        self._timeout = timeout
        self._online = online

    def _run(
        self,
        args: list[str],
        *,
        cwd: Path,
        copy: Copy | None = None,
        feed: str | None = None,
        index: Path | None = None,
    ) -> subprocess.CompletedProcess[str]:
        """`feed` goes to its standard input; `index` stands in for the checkout's own."""
        return self._start(args, cwd, copy, feed, index, raw=False)

    def _bytes(self, args: list[str], *, cwd: Path, feed: bytes | None = None) -> bytes:
        """What a command prints, as it is; `feed` goes in as it is too, its line ends included."""
        done = self._start(args, cwd, None, feed, None, raw=True)
        if done.returncode != 0:
            raise GitError(f"git {args[0]}")
        return done.stdout

    @overload
    def _start(
        self,
        args: list[str],
        cwd: Path,
        copy: Copy | None,
        feed: str | None,
        index: Path | None,
        *,
        raw: Literal[False],
    ) -> subprocess.CompletedProcess[str]: ...

    @overload
    def _start(
        self,
        args: list[str],
        cwd: Path,
        copy: Copy | None,
        feed: bytes | None,
        index: Path | None,
        *,
        raw: Literal[True],
    ) -> subprocess.CompletedProcess[bytes]: ...

    def _start(
        self,
        args: list[str],
        cwd: Path,
        copy: Copy | None,
        feed: str | bytes | None,
        index: Path | None,
        *,
        raw: bool,
    ) -> subprocess.CompletedProcess[Any]:
        argv = ["git", "-c", f"core.hooksPath={self._no_hooks}", "-c", "core.fsmonitor=false"]
        argv += ["-c", "core.longpaths=true", "-c", "core.quotepath=false", "-c", "submodule.recurse=false"]
        if copy is not None:
            argv += [f"--git-dir={copy.gitdir}", f"--work-tree={copy.root}"]
            cwd = copy.root
        env = run_env() if index is None else {**run_env(), "GIT_INDEX_FILE": str(index)}
        for name, value in (*_ASKS_NOBODY, *(_ONLINE if self._online else ())):
            set_in(env, name, value)
        words: dict[str, Any] = {} if raw else {"text": True, "encoding": "utf-8", "errors": "replace"}
        try:
            git = subprocess.Popen(
                [*argv, *args],
                cwd=cwd,
                env=env,
                stdin=subprocess.DEVNULL if feed is None else subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                **words,
                creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
            )
        except OSError as e:
            raise GitError("git could not be started; is it installed?") from e
        ends = clock.awake_s() + self._timeout
        with git:
            while True:
                try:
                    out, err = git.communicate(feed, timeout=max(ends - clock.awake_s(), 0.1))
                    return subprocess.CompletedProcess(argv, git.returncode, out, err)
                except subprocess.TimeoutExpired:
                    if clock.awake_s() < ends:  # the computer slept in the middle: git goes on
                        feed = None  # it was handed over already
                        continue
                    git.kill()
                    raise GitError(f"git {args[0]} took too long") from None
                except BaseException:
                    git.kill()
                    raise

    def _out(
        self,
        args: list[str],
        *,
        cwd: Path,
        copy: Copy | None = None,
        feed: str | None = None,
        index: Path | None = None,
    ) -> str:
        done = self._run(args, cwd=cwd, copy=copy, feed=feed, index=index)
        if done.returncode != 0:
            said = next((ln for ln in done.stderr.splitlines() if ln.strip()), "")
            raise GitError(said.removeprefix("fatal: ").removeprefix("error: ")[:200] or f"git {args[0]}")
        return done.stdout.strip()

    # --- the person's checkout ------------------------------------------------------------------------

    def begin(self, root: Path, message: str) -> None:
        """Makes `root` a repository whose first commit, unsigned, holds what is in it. Its branch is the
        one this computer's git starts with, else `main`. A file keeps its line ends as they were written, so
        going back to a version gives the same bytes."""
        self._out(["init", "-q"], cwd=root)
        self._out(["config", "core.autocrlf", "false"], cwd=root)
        if self._run(["config", "init.defaultBranch"], cwd=root).returncode != 0:
            self._out(["symbolic-ref", "HEAD", "refs/heads/main"], cwd=root)
        self._out(["add", "-A"], cwd=root)
        commit = ["-c", "commit.gpgsign=false", "commit", "--no-verify", "-q", "-m", message]
        self._out([*self._who(root), *commit], cwd=root)

    def top(self, folder: Path) -> Path:
        return Path(self._out(["rev-parse", "--show-toplevel"], cwd=folder))

    def where(self, folder: Path) -> tuple[Path, str, str | None]:
        """`top` of a folder and `head` there, asked at once."""
        lines = self._out(["rev-parse", "--show-toplevel", *_HEAD], cwd=folder).split("\n")
        if len(lines) == 3:
            return Path(lines[0]), lines[1], None if lines[2] == "HEAD" else lines[2]
        top = self.top(folder)
        return (top, *self.head(top))

    def head(self, top: Path) -> tuple[str, str | None]:
        """The commit checked out and its branch (None when no branch is)."""
        lines = self._out(["rev-parse", *_HEAD], cwd=top).split("\n")
        if len(lines) == 2:
            return lines[0], None if lines[1] == "HEAD" else lines[1]
        # a tag or branch named HEAD as well: git names no branch there, so each is asked by itself
        sha = self._out(["rev-parse", "--verify", "HEAD^{commit}"], cwd=top)
        done = self._run(["symbolic-ref", "-q", "--short", "HEAD"], cwd=top)
        return sha, done.stdout.strip() or None if done.returncode == 0 else None

    def add_copy(self, top: Path, at: Path, branch: str, base: str) -> Copy:
        at.parent.mkdir(parents=True, exist_ok=True)
        self._out(["worktree", "add", "-q", "-b", branch, str(at), base], cwd=top)
        return Copy(at, Path(self._out(["rev-parse", "--absolute-git-dir"], cwd=at)))

    def add_look(self, top: Path, at: Path, base: str) -> Copy:
        """A working copy of `base` on no branch: nothing done in it moves one."""
        at.parent.mkdir(parents=True, exist_ok=True)
        self._out(["worktree", "add", "-q", "--detach", str(at), base], cwd=top)
        return Copy(at, Path(self._out(["rev-parse", "--absolute-git-dir"], cwd=at)))

    def has(self, top: Path, sha: str) -> bool:
        return self._run(["cat-file", "-e", f"{sha}^{{commit}}"], cwd=top).returncode == 0

    def common(self, top: Path, one: str, other: str) -> str | None:
        """The newest commit that is inside both; None when there is none, or one of them is not there."""
        done = self._run(["merge-base", one, other], cwd=top)
        return done.stdout.strip() or None if done.returncode == 0 else None

    def tip_of(self, top: Path, branch: str) -> str:
        """The commit a branch stands at, whatever is checked out."""
        return self._out(["rev-parse", "--verify", f"refs/heads/{branch}^{{commit}}"], cwd=top)

    def _asked(self, top: Path, ref: str, sha: str) -> int:
        """0 when `sha` is inside `ref`, 1 when both are there and it is not, anything else when git
        cannot say."""
        return self._run(["merge-base", "--is-ancestor", sha, ref], cwd=top).returncode

    def _holds(self, top: Path, ref: str, sha: str) -> bool:
        return self._asked(top, ref, sha) == 0

    def holds(self, top: Path, ref: str, sha: str) -> bool:
        """Whether `sha` is inside `ref`."""
        return self._holds(top, ref, sha)

    def merged(self, top: Path, sha: str, branch: str) -> bool:
        """Whether `branch` holds `sha`, whatever is checked out."""
        return self._holds(top, f"refs/heads/{branch}", sha)

    def taken_in(self, top: Path, base: str, head: str, branch: str) -> bool:
        """Whether `branch` holds each commit from `base` to `head`, or one of its own that changes the
        same, as a rebase or a cherry-pick leaves it, whatever was changed there since."""
        done = self._run(["cherry", f"refs/heads/{branch}", head, base], cwd=top)
        return done.returncode == 0 and "+" not in {line[:1] for line in done.stdout.split("\n")}

    def merged_or_gone(self, top: Path, sha: str, branch: str) -> bool | None:
        """`merged`, or None when `sha` is not in the repository. An answer of "not inside" already says
        that it is, so only a question git could not answer is followed by `has`."""
        code = self._asked(top, f"refs/heads/{branch}", sha)
        if code not in (0, 1) and not self.has(top, sha):
            return None
        return code == 0

    def reached(self, top: Path, branch: str, base: str, shas: list[str]) -> bool:
        """Whether `branch` now holds one of `shas` that it did not hold at `base`."""
        if not shas:
            return False
        since = self._run(["rev-list", f"refs/heads/{branch}", f"^{base}"], cwd=top)
        if since.returncode == 0:
            return not set(shas).isdisjoint(since.stdout.split())
        # the branch or the base is not there to be listed: each commit is asked about by itself
        return any(
            not self._holds(top, base, sha) and self.merged(top, sha, branch) for sha in dict.fromkeys(shas)
        )

    def unclean(self, top: Path) -> str | None:
        """`busy` while a merge or rebase is under way, `dirty` with changes to tracked files that are not
        committed, else None. A file git does not track is no reason by itself: see `in_the_way`."""
        ask = [word for name in _UNDER_WAY for word in ("--git-path", name)]
        paths = self._out(["rev-parse", *ask], cwd=top).split("\n")
        if len(paths) != len(_UNDER_WAY):  # a line break in the folder's name: not guessed at
            raise GitError("git rev-parse")
        if any((top / path).exists() for path in paths):
            return "busy"
        # what changed inside a submodule is no change of this folder: no merge writes there
        status = ["status", "--porcelain", "--untracked-files=no", "--ignore-submodules=dirty"]
        return "dirty" if self._out(["--no-optional-locks", *status], cwd=top) else None

    def own_changes(self, top: Path) -> tuple[list[str], list[str]]:
        """What differs on disk from the commit checked out: the tracked files, and those git does not track
        and is not told to ignore."""
        args = ["--no-optional-locks", "status", "--porcelain", "-z", "--untracked-files=all"]
        done = self._run([*args, "--no-renames", "--ignore-submodules=dirty"], cwd=top)
        if done.returncode != 0:
            raise GitError("git status")
        tracked: list[str] = []
        new: list[str] = []
        for entry in done.stdout.split("\0"):
            if entry:
                (new if entry.startswith("??") else tracked).append(entry[3:])
        return tracked, new

    def ignored(self, top: Path, paths: list[str]) -> set[str]:
        """Those of `paths` git is told to ignore."""
        if not paths:
            return set()
        done = self._run(["check-ignore", "--no-index", "-z", "--stdin"], cwd=top, feed="\0".join(paths))
        if done.returncode not in (0, 1):
            raise GitError("git check-ignore")
        return {path for path in done.stdout.split("\0") if path}

    def story(self, top: Path, ref: str, key: str, most: int) -> list[Entry]:
        """The commits of a branch's own line, the newest first: what was merged into it is one. `key`: the
        trailer Athena marks hers with."""
        shown = f"%H%x1f%cI%x1f%s%x1f%(trailers:key={key},valueonly)%x1e"
        out = self._out(["log", "--first-parent", f"--max-count={most}", f"--format={shown}", ref], cwd=top)
        found = [entry.strip("\n").split("\x1f") for entry in out.split("\x1e") if entry.strip()]
        # the oldest one's empty ends are gone with the output's: str.strip takes the separators too
        return [Entry(f[0], f[1], *(x.strip() for x in [*f[2:4], "", ""][:2])) for f in found if len(f) > 1]

    def keep(self, top: Path, paths: list[str], message: str) -> bool:
        """Commits what `paths` hold on disk now, unsigned; False when that is what the commit holds
        already (only the line ends differ, say)."""
        listed = ["--pathspec-from-file=-", "--pathspec-file-nul"]
        self._out(["--literal-pathspecs", "add", "-A", *listed], cwd=top, feed="\0".join(paths))
        if self._run(["diff", "--cached", "--quiet"], cwd=top).returncode == 0:
            return False
        commit = ["-c", "commit.gpgsign=false", "commit", "--no-verify", "-q", "-m", message]
        self._out([*self._who(top), *commit], cwd=top)
        return True

    def forward(self, top: Path, sha: str) -> None:
        """Moves the clean checkout and its branch to `sha`, which grew from where it stands."""
        try:
            self._out(["merge", "--ff-only", "-q", sha], cwd=top)
        except GitError:
            with contextlib.suppress(GitError):
                self.put_back(top, sha)
            raise

    def put_back(self, top: Path, sha: str) -> None:
        """After a move to `sha` that broke off (a file another program holds open): what git wrote already is
        as HEAD has it again. A file that holds anything else was written in this very moment by the person or
        a program of theirs, and stays."""
        tracked, new = self.own_changes(top)
        differ = ["diff", "--name-only", "-z", "--no-renames", "--no-ext-diff"]
        done = self._run([*differ, "--ignore-submodules=dirty", sha], cwd=top)
        if done.returncode != 0:
            raise GitError("git diff")
        others = set(done.stdout.split("\0"))
        if written := [path for path in tracked if path not in others]:
            listed = ["--pathspec-from-file=-", "--pathspec-file-nul"]
            back = ["--literal-pathspecs", "checkout", "-q", "HEAD", *listed]
            self._out(back, cwd=top, feed="\0".join(written))
        wanted = self.held(top, sha) if new else {}
        for path in new:
            if path in wanted and self._out(["hash-object", "--", path], cwd=top) == wanted[path][1]:
                (top / path).unlink(missing_ok=True)

    def branches(self, top: Path) -> list[str]:
        """The branches there are, the one last worked on first."""
        ask = ["for-each-ref", "--sort=-committerdate", "--format=%(refname:lstrip=2)", "refs/heads"]
        return self._out(ask, cwd=top).splitlines()

    def show(self, top: Path, branch: str) -> None:
        """Checks a branch out; git carries what is not committed along, or refuses. It refuses too where a
        file it is told to ignore stands in the way, which it would replace without a word."""
        self._out(["checkout", "-q", "--no-overwrite-ignore", branch, "--"], cwd=top)

    def branch_here(self, top: Path, name: str) -> None:
        """A new branch at the commit checked out, checked out."""
        self._out(["checkout", "-q", "-b", name], cwd=top)

    def held(self, top: Path, ref: str, under: Sequence[str] = ()) -> dict[str, tuple[str, str, int]]:
        """The files of a commit: the mode, the object and the size of each. A submodule has size -1.
        `under`: only those folders and files of it, each by its path."""
        args = ["ls-tree", "-r", "-l", "-z", "--full-tree", ref, *(["--", *under] if under else [])]
        done = self._run(["--literal-pathspecs", *args], cwd=top)
        if done.returncode != 0:
            raise GitError("git ls-tree")
        out: dict[str, tuple[str, str, int]] = {}
        for entry in done.stdout.split("\0"):
            meta, _, path = entry.partition("\t")
            if path:
                mode, _, sha, size = meta.split()
                out[path] = (mode, sha, int(size) if size.isdigit() else -1)
        return out

    def blob(self, top: Path, sha: str) -> bytes:
        return self._bytes(["cat-file", "blob", sha], cwd=top)

    def blobs(self, top: Path, shas: Sequence[str]) -> dict[str, bytes]:
        """What each of these objects holds, asked in one go; one that is not there is left out."""
        if not shas:
            return {}
        feed = "".join(f"{sha}\n" for sha in dict.fromkeys(shas)).encode("ascii")
        told = self._bytes(["cat-file", "--batch"], cwd=top, feed=feed)
        out: dict[str, bytes] = {}
        at = 0
        while (end := told.find(b"\n", at)) >= 0:
            words = told[at:end].split(b" ")
            at = end + 1
            if len(words) != 3 or not words[2].isdigit():
                continue  # "<name> missing"
            size = int(words[2])
            if words[1] == b"blob":
                out[words[0].decode("ascii")] = told[at : at + size]
            at += size + 1
        return out

    def tree_with(self, top: Path, ref: str, files: dict[str, tuple[str, str] | None]) -> str:
        """The tree of `ref` with each of `files` as given (its mode and object), or without it. Nothing of
        the checkout is touched, its index included."""
        with tempfile.TemporaryDirectory(prefix="athena-index-", ignore_cleanup_errors=True) as held:
            index = Path(held) / "index"
            self._out(["read-tree", ref], cwd=top, index=index)
            if files:
                lines = [
                    f"0 {'0' * 40}\t{path}" if at is None else f"{at[0]} {at[1]}\t{path}"
                    for path, at in files.items()
                ]
                self._out(["update-index", "-z", "--index-info"], cwd=top, feed="\0".join(lines), index=index)
            return self._out(["write-tree"], cwd=top, index=index)

    def nothing(self, top: Path) -> str:
        """The tree that holds no file."""
        return self._out(["hash-object", "-t", "tree", "--stdin"], cwd=top, feed="")

    def clash(self, top: Path, ours: str, theirs: str, base: str | None = None) -> list[str]:
        """The files in which a merge of two commits meets the same place twice; `base` as in
        `merged_tree`."""
        if base is not None:
            alone = ["commit-tree", f"{ours}^{{tree}}", "-p", base, "-m", "compared"]
            ours = self._out([*_FALLBACK, *alone], cwd=top)
        args = ["merge-tree", "--write-tree", "--no-messages", "--name-only", "-z", ours, theirs]
        done = self._run(args, cwd=top)
        if done.returncode not in (0, 1):
            raise GitError("git merge-tree")
        return [p for p in done.stdout.split("\0")[1:] if p] if done.returncode else []

    def differing(self, top: Path, old: str, new: str | None, only: list[str] | None = None) -> list[Lines]:
        """The files that differ between two commits, or a commit and what is on disk (`new` None), a rename
        as both its names, without the places."""
        args = ["diff", "--raw", "--numstat", "-z", "--no-renames", "--no-ext-diff", "--no-textconv"]
        args += ["--ignore-submodules=dirty", old, *([] if new is None else [new]), "--", *(only or [])]
        done = self._run(["--literal-pathspecs", *args], cwd=top)
        if done.returncode != 0:
            raise GitError("git diff")
        how: dict[str, str] = {}
        out: list[Lines] = []
        fields = iter(done.stdout.split("\0"))
        for one in fields:
            if one.startswith(":"):  # first each file and what became of it, then the lines of each
                how[next(fields, "")] = one.rsplit(" ", 1)[-1][:1]
                continue
            parts = one.split("\t", 2)
            if len(parts) == 3:
                added, removed = (int(p) if p.isdigit() else None for p in parts[:2])
                out.append(Lines(parts[2], how.get(parts[2], "M"), added, removed))
        return out

    def patch(self, top: Path, old: str, new: str, around: int = 8) -> str:
        """What changed between two commits as git writes it, `around` lines beside each change. A rename is
        one file gone and one come."""
        how = ["--no-renames", "--no-ext-diff", "--no-textconv", "--no-color", f"--unified={around}"]
        return self._out(["diff", *how, old, new, "--"], cwd=top)

    def places(self, top: Path, old: str, new: str | None, one: Lines) -> Lines:
        """`one` of `differing` with the places it differs in."""
        args = ["diff", "-U0", "--no-color", "--no-renames", "--no-ext-diff", "--no-textconv", old]
        args += [*([] if new is None else [new]), "--", one.path]
        done = self._run(["--literal-pathspecs", *args], cwd=top)
        if done.returncode != 0:
            raise GitError("git diff")
        parts: list[tuple[int, tuple[str, ...], tuple[str, ...]]] = []
        at: int | None = None  # none yet: the lines above the first place are git's own
        was: list[str] = []
        now: list[str] = []
        for line in [*done.stdout.split("\n"), "@@ -0 +0 @@"]:
            if found := _PLACE.match(line):
                if at is not None and (was or now):
                    parts.append((at, tuple(was), tuple(now)))
                at, was, now = int(found[1]), [], []
            elif at is not None:
                if line.startswith("-"):
                    was.append(line[1:].rstrip("\r"))
                elif line.startswith("+"):
                    now.append(line[1:].rstrip("\r"))
        return replace(one, parts=tuple(parts))

    def paths(self, top: Path, old: str, new: str, *only: str) -> list[str]:
        """The files that differ between two commits or trees, a rename as both its names."""
        args = ["diff", "--name-only", "-z", "--no-renames", "--no-ext-diff", *only, old, new]
        done = self._run(args, cwd=top)
        if done.returncode != 0:
            raise GitError("git diff")
        return [path for path in done.stdout.split("\0") if path]

    def tree(self, top: Path, ref: str) -> str:
        """What a commit holds, by its id: two commits with one tree hold the same files."""
        return self._out(["rev-parse", "--verify", f"{ref}^{{tree}}"], cwd=top)

    def merged_tree(self, top: Path, ours: str, theirs: str, base: str | None = None) -> str | None:
        """The tree a merge of two commits gives, None when they conflict; nothing on disk is touched.
        `base`: what the two are compared with, in place of the commit git finds; `theirs` grew from it."""
        if base is not None:
            # merge-tree itself takes a base only since git 2.40. Any git that has it finds the base when
            # `ours` is given as a commit that grew from there too, which nothing ever names again
            alone = ["commit-tree", f"{ours}^{{tree}}", "-p", base, "-m", "compared"]
            ours = self._out([*_FALLBACK, *alone], cwd=top)
        done = self._run(["merge-tree", "--write-tree", "--no-messages", ours, theirs], cwd=top)
        if done.returncode not in (0, 1):
            raise GitError("git merge-tree")
        return done.stdout.strip() if done.returncode == 0 else None

    def commit_of(self, top: Path, tree: str, parents: list[str], message: str) -> str:
        """A commit of `tree` on no branch, unsigned."""
        on = [word for parent in parents for word in ("-p", parent)]
        return self._out([*self._who(top), "commit-tree", tree, *on, "-m", message], cwd=top)

    def joined(self, top: Path, ours: str, theirs: str, message: str, *, both: bool = False) -> str | None:
        """A commit that holds what both hold: one of the two when it does already, else a merge of them.
        None when they conflict. `both`: the two commits themselves are to be inside it, so one whose files
        are all there is does not do."""
        if self._holds(top, theirs, ours):
            return theirs
        if self._holds(top, ours, theirs):
            return ours
        tree = self.merged_tree(top, ours, theirs)
        if tree is None:
            return None
        same = None if both else next((one for one in (theirs, ours) if self.tree(top, one) == tree), None)
        return same or self.commit_of(top, tree, [theirs, ours], message)

    def in_the_way(self, top: Path, paths: list[str]) -> list[str]:
        """The files and folders on disk that git does not track and that writing `paths` would replace.
        Git itself keeps a merge from overwriting one only when it is not ignored."""
        found: dict[str, None] = {}
        listed = self._run(["ls-files", "-z"], cwd=top)
        if listed.returncode != 0:
            raise GitError("git ls-files")
        # Windows and macOS hold one file for a name in either case
        fold = str.casefold if sys.platform in ("win32", "darwin") else str
        tracked = {fold(path) for path in listed.stdout.split("\0") if path}
        for path in paths:
            parts = path.split("/")
            for above in ("/".join(parts[:i]) for i in range(1, len(parts))):
                at = top / above
                if os.path.lexists(at) and (_is_link(at) or not at.is_dir()) and fold(above) not in tracked:
                    found[above] = None
                    break
            else:
                at = top / path
                if not os.path.lexists(at) or fold(path) in tracked:
                    continue
                # a file of theirs, or a folder with some where a file would be
                if (
                    _is_link(at)
                    or not at.is_dir()
                    or self._out(["ls-files", "--others", "--", f":(literal){path}"], cwd=top)
                ):
                    found[path] = None
        return list(found)

    def settings(self, config: Path) -> dict[str, list[str | None]]:
        """One settings file's keys and values, read outside any repository."""
        done = self._run(["config", "--file", str(config), "--list", "-z"], cwd=self._no_hooks.parent)
        if done.returncode != 0:
            raise GitError("git config")
        held: dict[str, list[str | None]] = {}
        for entry in done.stdout.split("\0"):
            if entry:
                key, newline, value = entry.partition("\n")
                held.setdefault(key, []).append(value if newline else None)  # None: named, no value
        return held

    def set_setting(self, config: Path, key: str, values: list[str | None], *, held: bool) -> None:
        """Makes one key of a settings file hold `values`; `held`: it holds something now."""
        edit, cwd = ["config", "--file", str(config)], self._no_hooks.parent
        if held:
            self._out([*edit, "--unset-all", key], cwd=cwd)
        for value in values:
            self._out([*edit, "--add", key, "true" if value is None else value], cwd=cwd)

    def _who(self, cwd: Path, copy: Copy | None = None) -> list[str]:
        if self._run(["config", "user.email"], cwd=cwd, copy=copy).returncode == 0:
            return []
        return _FALLBACK

    def merge(self, top: Path, sha: str, message: str) -> None:
        """One merge commit of `sha` into what is checked out; on a conflict nothing is left of it."""
        merge = [*self._who(top), "merge", "--no-ff", "--no-edit", "--no-verify", "-m", message, sha]
        try:
            self._out(merge, cwd=top)
        except GitError:
            with contextlib.suppress(GitError):
                self._out(["merge", "--abort"], cwd=top)
            raise

    def take_in(self, copy: Copy, sha: str, message: str) -> bool:
        """Merges `sha` into the copy's HEAD, unsigned; False when it does not go, and nothing is left of
        the attempt."""
        who = self._who(copy.root, copy)
        args = [*who, "-c", "commit.gpgsign=false", "merge", "--no-edit", "--no-verify", "-m", message, sha]
        if self._run(args, cwd=copy.root, copy=copy).returncode == 0:
            return True
        self._run(["merge", "--abort"], cwd=copy.root, copy=copy)
        return False

    def forget_copy(self, top: Path, root: Path) -> None:
        """Drops git's note of one working copy whose folder is gone. Not `worktree prune`, which would
        also drop the person's own copies that happen to be away (a drive not plugged in)."""
        with contextlib.suppress(GitError):
            self._out(["worktree", "remove", "--force", str(root)], cwd=top)

    def drop_branch(self, top: Path, branch: str, sha: str) -> None:
        """Deletes a run's branch while it still stands at `sha`: with anything more on it, it stays."""
        self._run(["update-ref", "-d", f"refs/heads/{branch}", sha], cwd=top)

    def drop_empty_branch(self, top: Path, branch: str, *bases: str) -> None:
        """Deletes a run's branch when nothing was committed on it: it stands at one of `bases`."""
        done = self._run(["rev-parse", "--verify", "-q", f"refs/heads/{branch}"], cwd=top)
        if done.returncode == 0 and done.stdout.strip() in bases:
            with contextlib.suppress(GitError):
                self._out(["branch", "-D", branch], cwd=top)

    # --- where a branch is sent (ADR 0213) ---------------------------------------------------------

    def remote_of(self, top: Path, branch: str) -> Remote | None:
        """Where the person's git sends a branch, under the same name; None when that is nowhere, or not one
        place that is read from as well: a second address, a mirror, a way of its own to get there."""
        done = self._run(["config", "--list", "-z"], cwd=top)
        if done.returncode != 0:
            raise GitError("git config")
        held: dict[str, str] = {}
        for entry in done.stdout.split("\0"):
            key, _, value = entry.partition("\n")
            held[key] = value  # the last one said counts
        names = self._out(["remote"], cwd=top).splitlines()
        asked = (f"branch.{branch}.pushremote", "remote.pushdefault", f"branch.{branch}.remote")
        only = names[0] if len(names) == 1 else ""
        name = next((held[k] for k in asked if held.get(k)), "origin" if "origin" in names else only)
        if name not in names or held.get(f"branch.{branch}.merge", f"refs/heads/{branch}") != (
            f"refs/heads/{branch}"
        ):
            return None
        if held.get(f"remote.{name}.mirror", "false") != "false" or f"remote.{name}.vcs" in held:
            return None
        read = self._out(["remote", "get-url", "--all", name], cwd=top).splitlines()
        sent = self._out(["remote", "get-url", "--all", "--push", name], cwd=top).splitlines()
        shown = _shown_address(sent[0]) if len(sent) == 1 and read == sent else None
        return Remote(name, shown) if shown else None

    def there(self, top: Path, remote: Remote, branch: str) -> str | None:
        """The commit the branch stood at there when it was last asked or sent to."""
        ref = f"refs/remotes/{remote.name}/{branch}^{{commit}}"
        done = self._run(["rev-parse", "--verify", "-q", ref], cwd=top)
        return done.stdout.strip() or None if done.returncode == 0 else None

    def _reach(self, top: Path, args: list[str]) -> subprocess.CompletedProcess[str]:
        """A command that leaves this computer. ssh is told to ask nothing, unless the person has named a
        program of their own for it."""
        git = Git(self._no_hooks, self._timeout, online=True)
        own = ["-c", "gc.auto=0", "-c", "maintenance.auto=false"]
        if (
            "GIT_SSH_COMMAND" not in run_env()
            and self._run(["config", "core.sshCommand"], cwd=top).returncode
        ):
            own += ["-c", "core.sshCommand=ssh -o BatchMode=yes"]
        try:
            done = git._run([*own, *args], cwd=top)
        except GitError as e:  # it took too long: nobody knows how far it came
            raise NotThere("away") from e
        if done.returncode == 0:
            return done
        said = f"{done.stdout}\n{done.stderr}"
        if _BEHIND.search(said):
            raise NotThere("behind")
        if refused := _REFUSED.search(said):
            raise NotThere("refused", " ".join(redact(refused[1] or "").split())[:120])
        if "couldn't find remote ref" in said:
            raise NotThere("missing")
        raise NotThere("sign_in" if _SIGN_IN.search(said) else "away")

    def fetch(self, top: Path, remote: Remote, branch: str) -> str:
        """Asks how the branch stands there; the commit. Nothing of the person's moves."""
        into = f"+refs/heads/{branch}:refs/remotes/{remote.name}/{branch}"
        how = ["--quiet", "--no-tags", "--no-prune", "--no-recurse-submodules", "--no-write-fetch-head"]
        self._reach(top, ["fetch", *how, remote.name, into])
        found = self.there(top, remote, branch)
        if found is None:
            raise NotThere("missing")
        return found

    def push(self, top: Path, remote: Remote, branch: str, sha: str) -> None:
        """Sends one commit as the branch's newest, never by force: `behind` when the branch moved."""
        how = ["--porcelain", "--no-force", "--no-follow-tags", "--recurse-submodules=no", "--no-signed"]
        self._reach(top, ["push", *how, "--no-verify", remote.name, f"{sha}:refs/heads/{branch}"])

    def weighs(self, top: Path, have: str, want: str) -> int:
        """How many bytes the commits hold that `want` has and `have` has not."""
        ask = ["rev-list", "--disk-usage", "--objects", want, "--not", have]
        return int(self._out(ask, cwd=top) or 0)

    def brought(self, top: Path, have: str, want: str) -> dict[str, str]:
        """What the commits that `want` has and `have` has not bring to whoever reads them: the lines each
        adds, by file, one taken out again later included; under "" their messages. A file of any kind is read
        as text."""
        how = ["-p", "--cc", "-a", "-U0", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color"]
        how += ["--src-prefix=a/", "--dst-prefix=b/", "--format=%x01%n%B%x02"]
        raw = self._bytes(["log", *how, want, "--not", have], cwd=top).decode("utf-8", "replace")
        out: dict[str, list[str]] = {"": []}
        path, columns, told = "", 0, False
        for text in raw.replace("\0", "").split("\n"):
            if text == "\x01":
                path, columns, told = "", 0, True
            elif told:
                told = not text.endswith("\x02")
                out[""].append(text.rstrip("\x02"))
            elif columns and text[:1] in ("+", "-", " ", "\\"):  # inside a place: one sign for each parent
                if "+" in text[:columns]:
                    out.setdefault(path, []).append(text[columns:])
            elif text.startswith("@@"):
                columns = len(text) - len(text.lstrip("@")) - 1
            else:  # git's own lines above a file's places
                columns = 0
                if text.startswith("+++ "):
                    path = text[4:].strip('"\t').removeprefix("b/")
                    if path != "/dev/null":  # one that goes brings nothing
                        out.setdefault(path, [])
        return {name: "\n".join(lines) for name, lines in out.items()}

    def apart(self, top: Path, at: str, brought: dict[str, str]) -> list[str]:
        """Which files of `brought` are large ones that git keeps apart from its commits (git LFS): by what
        stands in them, or by the attributes they have at `at`."""
        names = [name for name in brought if name]
        if not names:
            return []
        ask, feed = ["check-attr", "-z", "--stdin", "filter"], "\0".join(names) + "\0"
        done = self._run([f"--attr-source={at}", *ask], cwd=top, feed=feed)
        if done.returncode != 0:  # git before 2.41 knows only the attributes of the folder as it is
            done = self._run(ask, cwd=top, feed=feed)
        said = done.stdout.split("\0")
        by_rule = {path for path, value in zip(said[::3], said[2::3], strict=False) if value == "lfs"}
        return [name for name in names if name in by_rule or _POINTER.search(brought[name])]

    # --- the working copy -----------------------------------------------------------------------------

    def on_branch(self, copy: Copy, branch: str, base: str) -> bool:
        """Whether the copy is still on its branch, grown from where it started."""
        done = self._run(["symbolic-ref", "-q", "HEAD"], cwd=copy.root, copy=copy)
        if done.stdout.strip() != f"refs/heads/{branch}":
            return False
        ancestor = self._run(["merge-base", "--is-ancestor", base, "HEAD"], cwd=copy.root, copy=copy)
        return ancestor.returncode == 0

    def after_setup(self, copy: Copy) -> list[str]:
        """Right after setup, before anyone has worked in the copy: puts back every tracked file it
        changed (a lockfile rewritten, say) and answers what it left that git does not ignore, a whole
        new folder as one path, so none of it is taken as the run's work."""
        self._out(["reset", "-q"], cwd=copy.root, copy=copy)
        self._unlinked(copy, self._listed(copy, "--cached"))  # before anything is written back
        self._out(["checkout", "-q", "--", "."], cwd=copy.root, copy=copy)
        listed = self._run(
            ["ls-files", "-z", "--others", "--exclude-standard", "--directory", "--no-empty-directory"],
            cwd=copy.root,
            copy=copy,
        )
        if listed.returncode != 0:
            raise GitError("git ls-files")
        return [path for path in listed.stdout.split("\0") if path]

    def left_ignored(self, copy: Copy) -> list[str]:
        """What stands in the copy that git ignores, a whole folder as one path."""
        return self._listed(copy, "--others", "--ignored", "--exclude-standard", "--directory")

    def stage(self, copy: Copy, leave: list[str], scratch: Path) -> bool:
        """Stages everything git does not ignore but `leave`, what programs left behind and the submodules;
        whether anything is staged. The paths to leave go in a file in `scratch`: a command line holds only
        so many."""
        left = tuple(path.rstrip("/") + "/" for path in leave)
        listed = self._listed(
            copy, "-t", "--cached", "--others", "--exclude-standard"
        )  # "? " before a new one
        taken = [one for one in listed if not one[2:].startswith(left)]
        self._unlinked(copy, [one[2:] for one in taken])
        for one in taken:
            if one.startswith("? "):
                _unmark(copy.root / one[2:])
        add = ["add", "-A"]
        leave = [*leave, *_left_behind(taken), *self._submodules(copy)]
        if leave:
            spec = scratch / "leave-out"
            paths = [".", *(f":(exclude,literal){p}" for p in leave)]
            spec.write_bytes("\0".join(paths).encode("utf-8"))
            add += [f"--pathspec-from-file={spec}", "--pathspec-file-nul"]
        self._out(add, cwd=copy.root, copy=copy)
        return self._run(["diff", "--cached", "--quiet"], cwd=copy.root, copy=copy).returncode != 0

    def _listed(self, copy: Copy, *which: str) -> list[str]:
        listed = self._run(["ls-files", "-z", *which], cwd=copy.root, copy=copy)
        if listed.returncode != 0:
            raise GitError("git ls-files")
        return [path for path in listed.stdout.split("\0") if path]

    def _unlinked(self, copy: Copy, paths: list[str]) -> None:
        """Raises LinkedFolder when the way to one of `paths` goes through a link. Git goes through a
        Windows junction as through a folder, so what it restores or stages there is outside the copy,
        wherever a command in it pointed the junction."""
        if _is_link(copy.root):
            raise LinkedFolder(".")
        seen = {""}
        for path in paths:
            parts = path.rstrip("/").split("/")[:-1]
            for above in ("/".join(parts[: i + 1]) for i in range(len(parts))):
                if above in seen:
                    continue
                if _is_link(copy.root / above):
                    raise LinkedFolder(above)
                seen.add(above)

    def _submodules(self, copy: Copy) -> list[str]:
        """The submodules of the copy. To see whether one changed, git goes into its folder and runs what
        that folder's own settings name, which in a working copy is whatever was written there. So none is
        staged: a run never moves a submodule."""
        found: dict[str, None] = {}
        for args in (["ls-files", "-s", "-z"], ["ls-tree", "-r", "-z", "HEAD"]):
            listed = self._run(args, cwd=copy.root, copy=copy)
            if listed.returncode != 0:
                raise GitError(f"git {args[0]}")
            for entry in listed.stdout.split("\0"):
                meta, _, path = entry.partition("\t")
                if meta.startswith("160000 ") and path:  # a commit of another repository
                    found[path] = None
        return list(found)

    def commit(self, copy: Copy, message: str) -> None:
        """Commits what is staged, unsigned: nobody is there to sign it, and nobody has read it yet."""
        who = self._who(copy.root, copy)
        self._out(
            [*who, "-c", "commit.gpgsign=false", "commit", "--no-verify", "-q", "-m", message],
            cwd=copy.root,
            copy=copy,
        )

    def tip(self, copy: Copy) -> str:
        return self._out(["rev-parse", "HEAD"], cwd=copy.root, copy=copy)

    def stand_on(self, copy: Copy, sha: str) -> None:
        """Moves the copy's branch and its tracked files to `sha`; what git does not track stays."""
        self._unlinked(copy, self._listed(copy, "--cached"))  # before anything is written there
        self._out(["reset", "-q", "--hard", sha], cwd=copy.root, copy=copy)

    def restore(self, copy: Copy, ref: str, paths: list[str]) -> None:
        """Makes `paths` in the copy what `ref` holds, whatever stands there now."""
        if not paths:
            return
        self._unlinked(copy, paths)
        for path in paths:
            at = copy.root / path
            if _is_link(at) or at.is_dir():
                delete_tree(at)
        listed = ["--pathspec-from-file=-", "--pathspec-file-nul"]
        back = ["--literal-pathspecs", "checkout", "-q", ref, *listed]
        self._out(back, cwd=copy.root, copy=copy, feed="\0".join(paths))

    def take_over(self, copy: Copy, base: str, head: str, may: Callable[[str], bool]) -> list[str]:
        """Puts what `head` changed since `base` into the copy: plain files, and only those that `may`."""
        was, now = self.held(copy.root, base), self.held(copy.root, head)
        moved = [p for p in sorted({*was, *now}) if was.get(p) != now.get(p) and may(p)]
        there = [p for p in moved if p in now and now[p][0] in ("100644", "100755")]
        self.restore(copy, head, there)
        gone = [p for p in moved if p not in now]
        self._unlinked(copy, gone)
        for path in gone:
            (copy.root / path).unlink(missing_ok=True)
        return [*there, *gone]

    def move_branch(self, top: Path, branch: str, sha: str) -> None:
        """Moves a branch whose copy is gone. Git refuses it for one that is checked out anywhere."""
        self._out(["branch", "-f", branch, sha], cwd=top)

    def made(self, copy: Copy) -> list[str]:
        """The commits made in the copy, by its HEAD's reflog: not one it only moved to (a checkout, a
        reset, a fast-forward), which may be the person's own."""
        done = self._run(["log", "-g", "--format=%H%x09%gs", "HEAD"], cwd=copy.root, copy=copy)
        entries = [line.partition("\t") for line in done.stdout.splitlines()]
        if done.returncode != 0 or not entries:
            return [self.tip(copy)]
        return [
            sha
            for sha, _, what in entries
            if not what.startswith(_MOVED) and not what.endswith(": Fast-forward")
        ]

    def changed(self, at: Copy | Path, base: str, head: str) -> tuple[RunChanged, dict[str, str]]:
        """How much differs between two commits, and the files whose names the second no longer has, each
        with the name it has there instead ("" when it is deleted). Counted in a working copy or in the
        person's checkout."""
        args = ["diff", "--raw", "--numstat", "-z", "--find-renames", "--no-ext-diff", "--no-textconv"]
        args += [base, head]
        out = self._out(args, cwd=at.root, copy=at) if isinstance(at, Copy) else self._out(args, cwd=at)
        files = added = removed = 0
        gone: dict[str, str] = {}
        fields = iter(out.split("\0"))
        for field in fields:
            if field.startswith(":"):  # first each file and what became of it, then the lines of each
                how, name = field.rsplit(" ", 1)[-1], next(fields, "")
                if how[:1] in "DR":
                    gone[name] = next(fields, "") if how.startswith("R") else ""
                continue
            parts = field.split("\t", 2)
            if len(parts) != 3:
                continue
            files += 1
            added += int(parts[0]) if parts[0].isdigit() else 0  # "-" for a binary file
            removed += int(parts[1]) if parts[1].isdigit() else 0
            if not parts[2]:  # a rename: its two names follow
                next(fields, "")
                next(fields, "")
        return {"files": files, "added": added, "removed": removed}, gone


def _shown_address(raw: str) -> str | None:
    """An address without the name, password or token in it; None for a way git is not let go (`_ONLINE`)."""
    if "::" in raw:  # a program of its own
        return None
    if "://" in raw:
        try:
            at = urlsplit(raw)
            host = (at.hostname or "") + (f":{at.port}" if at.port else "")
        except ValueError:
            return None
        if at.scheme not in ("https", "ssh", "file"):
            return None
        return redact(f"{at.scheme}://{host}{at.path}")
    ssh = _SCP.match(raw)
    return redact(f"{ssh[1]}:{ssh[2]}" if ssh else raw)


def _is_link(path: Path) -> bool:
    """A symbolic link, or a Windows junction."""
    return path.is_symlink() or os.path.isjunction(path)


#: Files that no tool wants to begin with a byte order mark. Windows' own shell writes one, and so do agents
#: that write their files through it.
_UNMARKED = (
    *(".cjs", ".css", ".go", ".html", ".java", ".js", ".json", ".jsx", ".kt", ".md", ".mjs", ".py"),
    *(".rs", ".sh", ".sql", ".svg", ".toml", ".ts", ".tsx", ".yaml", ".yml"),
)


def _left_behind(listed: list[str]) -> list[str]:
    """Where new paths of `git ls-files -t` are a program's own store, from its folder down. A name the
    project keeps itself is its own business."""
    kept = {part for one in listed if not one.startswith("? ") for part in one[2:].split("/")}
    found: dict[str, None] = {}
    for one in listed:
        parts = one[2:].rstrip("/").split("/")
        at = next((n for n, part in enumerate(parts) if part in _STORES and part not in kept), None)
        if one.startswith("? ") and at is not None:
            found["/".join(parts[: at + 1])] = None
    return list(found)


def _unmark(path: Path) -> None:
    """Takes the mark off a new file of such a kind; any other file stays as it is."""
    if path.suffix.lower() not in _UNMARKED or path.is_symlink():
        return
    with contextlib.suppress(OSError):
        with path.open("rb") as file:
            if file.read(3) != codecs.BOM_UTF8:
                return
        path.write_bytes(path.read_bytes().removeprefix(codecs.BOM_UTF8))


def delete_tree(path: Path) -> bool:
    """Deletes a folder, deep paths and read-only files included; a link, the folder itself being one
    included, is removed, never followed. False when something stayed (a program still holds it)."""
    if not os.path.lexists(path):
        return True
    if _is_link(path):
        with contextlib.suppress(OSError):
            # a junction, and a folder's link on Windows, go as an empty folder does
            os.rmdir(path) if sys.platform == "win32" and os.path.isdir(path) else os.unlink(path)
        return not os.path.lexists(path)
    target = str(path.resolve())
    if sys.platform == "win32" and not target.startswith("\\\\"):
        target = "\\\\?\\" + target  # past 260 characters, as a node_modules tree is

    def writable(remove: Callable[..., Any], name: str, _: BaseException) -> None:
        with contextlib.suppress(OSError):
            os.chmod(name, stat.S_IWRITE)
            remove(name)

    shutil.rmtree(target, onexc=writable)
    return not os.path.lexists(path)

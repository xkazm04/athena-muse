"""Commits between two copies of one repository, as a git bundle in a file (docs/concepts/swarms, "Another
computer").

Everything happens in `Beside`: an empty repository of Athena's own in a scratch folder, which borrows the
objects of the person's and has none of its settings, hooks, remotes or refs. A bundle is made there, and one
that arrives is opened there first. Only the commit that was asked for, with what it is made of, then goes
into the person's repository; a bundle that is refused leaves nothing there. Nothing is fetched over a
network, and the person's repository is never told of a remote."""

from __future__ import annotations

import os
import re
from pathlib import Path

from athena.codes import Said, said
from athena.runs import guard
from athena.runs.git import Git, GitError, delete_tree

#: A large history takes git longer to pack and to check than the two minutes a run gives it.
BUNDLE_TIMEOUT_S = 900.0
#: Commits of its own line a copy names, the newest one by one and then ever further apart, and the tips of
#: its other branches: what the other side need not send.
HAS_NEAR, HAS_BRANCHES = 32, 32
#: The most lines, and the longest one, read of what heads a bundle.
HEAD_LINES, HEAD_LINE = 1000, 4096
#: Where a job's commits are named, here and in a bundle.
REFS = "refs/athena/work/"
SHA = re.compile(r"[0-9a-f]{40}(?:[0-9a-f]{24})?")
_SIGNED = re.compile(rb"# v[23] git bundle\n")


class BadBundle(Exception):
    """A bundle that is not what was agreed: why, in words."""

    def __init__(self, why: Said) -> None:
        super().__init__(why.text)
        self.why = why


def _damaged() -> BadBundle:
    return BadBundle(said("helping.damaged"))


def _more() -> BadBundle:
    return BadBundle(said("helping.more_came"))


def heads(path: Path) -> tuple[list[str], dict[str, str]]:
    """What heads a bundle: the commits it is built on, and its refs with where each stands. A bundle that
    leaves objects out (a filter) is damaged for our purpose."""
    needs: list[str] = []
    refs: dict[str, str] = {}
    try:
        with path.open("rb") as f:
            if not _SIGNED.fullmatch(f.readline(HEAD_LINE)):
                raise _damaged()
            for _ in range(HEAD_LINES):
                raw = f.readline(HEAD_LINE)
                if raw == b"\n":
                    return needs, refs
                line = raw.decode("utf-8", "replace")
                if not line.endswith("\n"):
                    raise _damaged()
                if line.startswith("@"):
                    if not line.startswith("@object-format="):
                        raise _damaged()
                    continue
                sha, _, name = line.removeprefix("-").rstrip("\n").partition(" ")
                if not SHA.fullmatch(sha):
                    raise _damaged()
                if line.startswith("-"):
                    needs.append(sha)
                elif not name or name in refs:
                    raise _damaged()
                else:
                    refs[name] = sha
    except OSError:
        raise _damaged() from None
    raise _damaged()


class Parcels(Git):
    """Git for commits that travel: what a copy has, and the repository beside it."""

    def __init__(self, no_hooks: Path, timeout: float = BUNDLE_TIMEOUT_S) -> None:
        super().__init__(no_hooks, timeout)

    def first_commit(self, top: Path) -> str | None:
        """The commit a repository's own line began with, which two copies of it share. None for one with no
        commit, or with only the end of its history."""
        try:
            if self._out(["rev-parse", "--is-shallow-repository"], cwd=top) != "false":
                return None
            return self._out(["rev-list", "--first-parent", "--max-parents=0", "HEAD"], cwd=top) or None
        except GitError:
            return None

    def has_commits(self, top: Path) -> list[str]:
        """Commits a copy has, newest first."""
        line = self._out(["rev-list", "--first-parent", "HEAD"], cwd=top).split()
        near = line[:HAS_NEAR]
        step, at = 2, HAS_NEAR
        while at < len(line):
            near.append(line[at])
            at, step = at + step, step * 2
        ask = ["for-each-ref", "--sort=-committerdate", f"--count={HAS_BRANCHES}", "--format=%(objectname)"]
        return list(dict.fromkeys([*near, *line[-1:], *self._out([*ask, "refs/heads"], cwd=top).split()]))

    def name(self, top: Path, ref: str, sha: str) -> None:
        self._out(["update-ref", ref, sha], cwd=top)

    def unname(self, top: Path, ref: str) -> None:
        self._run(["update-ref", "-d", ref], cwd=top)

    def named(self, top: Path) -> list[str]:
        """The names given here, without what stands before each."""
        listed = self._out(["for-each-ref", "--format=%(refname)", REFS], cwd=top)
        return [line.removeprefix(REFS) for line in listed.splitlines()]

    def beside(self, top: Path, at: Path) -> Beside:
        """The repository beside `top`, made in the folder `at`."""
        delete_tree(at)
        at.mkdir(parents=True)
        shape = self._out(["rev-parse", "--show-object-format"], cwd=top)
        self._out(["init", "-q", "--bare", f"--object-format={shape}", "--template=", "."], cwd=at)
        objects = guard.common_of(top) / "objects"
        (at / "objects" / "info").mkdir(parents=True, exist_ok=True)
        (at / "objects" / "info" / "alternates").write_bytes(objects.as_posix().encode("utf-8") + b"\n")
        return Beside(self, at, objects)


class Beside:
    def __init__(self, git: Parcels, at: Path, objects: Path) -> None:
        self._git, self.at, self._objects = git, at, objects

    def _known(self, sha: str) -> bool:
        return SHA.fullmatch(sha) is not None and self._git.has(self.at, sha)

    def make(self, to: Path, job: str, sha: str, has: list[str]) -> bool:
        """Writes the bundle of `sha` and what it is made of, less what grew into the commits of `has`. False
        when that is nothing: the other side has it all."""
        without = [f"^{one}" for one in has if self._known(one)]
        if self._git._out(["rev-list", "--max-count=1", sha, *without], cwd=self.at) == "":
            return False
        ref = f"{REFS}{job}"
        self._git._out(["update-ref", ref, sha], cwd=self.at)
        self._git._out(["bundle", "create", "-q", str(to.resolve()), ref, *without], cwd=self.at)
        return True

    def take(self, path: Path, job: str, sha: str, onto: str | None = None) -> None:
        """Opens a bundle: whole, of the one ref of `job`, standing at `sha`. With `onto`, `sha` is one commit
        whose only parent is that one. Its objects are then in the person's repository, under no ref. Raises
        BadBundle, and then nothing went there."""
        ref = f"{REFS}{job}"
        needs, refs = heads(path)
        if set(refs) != {ref}:
            raise _more()
        if refs[ref] != sha:
            raise _damaged()
        if not all(self._known(one) for one in needs):
            raise BadBundle(said("helping.not_there"))
        for n, one in enumerate(needs):  # git asks that what a bundle is built on is named
            self._git._out(["update-ref", f"refs/had/{n}", one], cwd=self.at)
        came = Path(os.path.relpath(path.resolve(), self.at.resolve())).as_posix()
        read = ["-c", "transfer.fsckObjects=true", "fetch", "-q", "--no-tags", "--no-write-fetch-head"]
        read += ["--no-auto-maintenance", "--no-recurse-submodules", came, f"{ref}:{ref}"]
        try:
            self._git._out(read, cwd=self.at)
        except GitError:
            raise _damaged() from None
        if onto is not None:
            self.grew(sha, onto)
        left = [f"^{one}" for one in ([onto] if onto is not None else needs)]
        feed = "\n".join([sha, *left]) + "\n"
        self._git._bytes(
            ["pack-objects", "-q", "--revs", "--non-empty", (self._objects / "pack" / "pack").as_posix()],
            cwd=self.at,
            feed=feed.encode(),
        )

    def grew(self, sha: str, onto: str) -> None:
        """Raises BadBundle unless `sha` is one commit on `onto` and on nothing else."""
        line = self._git._out(["rev-list", "--parents", "--max-count=1", sha], cwd=self.at)
        if line.split() != [sha, onto]:
            raise BadBundle(said("helping.other_parent"))

    def close(self) -> None:
        delete_tree(self.at)

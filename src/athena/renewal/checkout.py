"""The folder Athena runs from, as a renewal sees it: where new versions come from, what is newer, and what of
the person's stands in the way. It only reads and fetches; the helper moves it (`scripts/renew.mjs`)."""

from __future__ import annotations

import os
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from athena.codes import Said, said

#: The branch she is renewed on, here and there.
BRANCH = "main"
FETCH_S = 180.0
GIT_S = 60.0
#: How much of a commit names a version.
SHORT = 8
TITLES_MAX = 20
TITLE_CHARS = 200
#: The files in the way that are named.
FILES_SHOWN = 5
#: What only a new start of the app itself takes in: the shell, the packages, and what the window's dev server
#: read when it began. Everything else is there after a new start of the service.
WHOLE = re.compile(
    r"apps/desktop/(src-tauri|scripts)/.*|apps/desktop/(vite[^/]*|tsconfig[^/]*)"
    r"|(.*/)?(package\.json|\.npmrc)"
    r"|pnpm-(lock|workspace)\.yaml|uv\.lock|pyproject\.toml|(.*/)?\.env(\..*)?"
)
#: What the shell itself is built from.
SHELL = "apps/desktop/src-tauri/"
_UNDER_WAY = ("MERGE_HEAD", "rebase-merge", "rebase-apply", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_LOG")
_SCP = re.compile(r"[\w.-]+@[\w.-]+:(?!//).+")


class CheckoutError(Exception):
    """A git command that did not go."""


class Unreached(CheckoutError):
    """The address did not answer, or did not let her in."""


@dataclass(frozen=True)
class Newer:
    """A version her folder can go to, or why it cannot."""

    commit: str
    count: int
    titles: tuple[str, ...]
    held: Said | None = None


def shown(address: str) -> str:
    """An address without anything secret in it: no name and password, and nothing after the path."""
    if _SCP.fullmatch(address):
        return address
    try:
        parts = urlsplit(address)
        port = f":{parts.port}" if parts.port else ""
    except ValueError:
        return ""
    if parts.scheme not in ("http", "https", "ssh", "git", "file"):
        return address
    who = f"{parts.username}@" if parts.scheme == "ssh" and parts.username else ""
    return urlunsplit((parts.scheme, f"{who}{parts.hostname or ''}{port}", parts.path, "", ""))


def safe(address: str) -> bool:
    """Whether what comes from there is the same that was sent: this computer, or a way that proves who
    answers. Code from it runs here, so an open line and a helper program of git's own (`ext::`) are
    neither."""
    if "::" in address or address.startswith("-"):
        return False
    scheme = urlsplit(address).scheme if "://" in address else ""
    return scheme in ("https", "ssh", "file") if scheme else True


def git_env() -> dict[str, str]:
    """Git asks nobody, and nothing points it at another repository."""
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_") or k.upper() == "GIT_SSH"}
    return {
        **env,
        "GIT_TERMINAL_PROMPT": "0",
        "GCM_INTERACTIVE": "never",
        "GIT_ASKPASS": "",
        "SSH_ASKPASS": "",
        "SSH_ASKPASS_REQUIRE": "never",
        "GIT_ALLOW_PROTOCOL": "https:ssh:file",
    }


class Checkout:
    def __init__(self, root: Path, no_hooks: Path) -> None:
        """`no_hooks`: a folder that is not there, where git looks for hooks."""
        self.root = root
        self._set = [
            f"core.hooksPath={no_hooks}",
            "core.fsmonitor=false",
            "core.longpaths=true",
            "core.quotepath=false",
            "submodule.recurse=false",
            "gc.auto=0",
            "maintenance.auto=false",
        ]

    def git(self, *args: str, limit: float = GIT_S, ok: tuple[int, ...] = (0,)) -> str:
        argv = ["git", "--no-optional-locks", *(x for s in self._set for x in ("-c", s)), *args]
        try:
            done = subprocess.run(
                argv,
                cwd=self.root,
                env=git_env(),
                stdin=subprocess.DEVNULL,
                capture_output=True,
                timeout=limit,
                check=False,
                creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
            )
        except (OSError, subprocess.SubprocessError) as e:
            raise CheckoutError(f"git {args[0]}: {type(e).__name__}") from None
        if done.returncode not in ok:
            raise CheckoutError(f"git {args[0]}: exit {done.returncode}")  # its words may name the address
        return done.stdout.decode("utf-8", "replace")

    def _list(self, *args: str) -> list[str]:
        return [x for x in self.git(*args).split("\0") if x]

    # --- what it is ---------------------------------------------------------------------------------------

    def why_not(self) -> Said | None:
        """Why this folder is none she can renew."""
        if not (self.root / ".git").exists():
            return said("renewal.no_checkout")
        if not (self.root / ".git").is_dir():
            return said("renewal.linked")
        try:
            on = self.git("symbolic-ref", "-q", "--short", "HEAD", ok=(0, 1)).strip()
        except CheckoutError:
            return said("renewal.no_tools", name="git")
        if on != BRANCH:
            return said("renewal.not_main")
        address = self.address()
        if not address:
            return said("renewal.no_origin")
        return None if safe(address) else said("renewal.origin_unsafe")

    def address(self) -> str:
        """Where new versions come from, as git would ask it: secrets included, so only for git."""
        try:
            return self.git("remote", "get-url", "origin").strip()
        except CheckoutError:
            return ""

    def head(self) -> str:
        return self.git("rev-parse", "HEAD").strip()

    # --- what is newer ------------------------------------------------------------------------------------

    def fetch(self, address: str) -> str:
        """The newest version at `address`, brought here. By the address itself and not by its name: between
        the look at it and this, the name could come to mean another."""
        there = f"refs/remotes/origin/{BRANCH}"
        try:
            self.git(
                "fetch", "--quiet", "--no-tags", "--no-recurse-submodules", "--no-write-fetch-head",
                "--", address, f"+refs/heads/{BRANCH}:{there}",
                limit=FETCH_S,
            )  # fmt: skip
        except CheckoutError as e:
            raise Unreached(str(e)) from None
        return self.git("rev-parse", "--verify", f"{there}^{{commit}}").strip()

    def look(self, commit: str) -> Newer | None:
        """`commit` as something to go to; None when it is in here already."""
        head = self.head()
        if self._holds(head, commit):
            return None
        count = int(self.git("rev-list", "--count", f"{head}..{commit}"))
        titles = self.git("log", f"--max-count={TITLES_MAX}", "--format=%s%x00", f"{head}..{commit}")
        named = tuple(
            "".join(c for c in t.strip() if c.isprintable())[:TITLE_CHARS] for t in titles.split("\0")[:-1]
        )
        return Newer(commit, count, named, self.in_the_way(commit))

    def _holds(self, ref: str, commit: str) -> bool:
        try:
            self.git("merge-base", "--is-ancestor", commit, ref)
        except CheckoutError:
            return False
        return True

    def in_the_way(self, commit: str) -> Said | None:
        """What keeps the folder from going to `commit`: versions made here, something under way, or files the
        person changed or put there that it changes too. Theirs that it does not touch are none of its
        business."""
        if any((self.root / ".git" / name).exists() for name in _UNDER_WAY):
            return said("renewal.under_way")
        head = self.head()
        if not self._holds(commit, head):
            return said("renewal.own_versions", n=int(self.git("rev-list", "--count", f"{commit}..{head}")))
        theirs = self.changes(commit)
        mine = {
            e[3:]
            for e in self._list("status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all")
        }
        hits = mine & set(theirs)
        # An ignored file is overwritten by git without a word: one it would bring that is there already is
        # kept.
        known = {p.casefold() for p in self._list("ls-files", "-z")}
        hits |= {p for p in theirs if p.casefold() not in known and os.path.lexists(self.root / p)}
        for path in theirs:  # a file of theirs where a folder has to be
            for up in Path(path).parents:
                if up.as_posix() in mine:
                    hits.add(up.as_posix())
        if not hits:
            return None
        named = sorted(hits)[:FILES_SHOWN]
        plain = ["".join(c if c.isprintable() else "?" for c in n) for n in named]
        return said("renewal.own_changes", files=[*plain, *(["..."] if len(hits) > len(named) else [])])

    def changes(self, commit: str) -> list[str]:
        """The files that differ between what is checked out and `commit`."""
        return self._list("diff", "--name-only", "--no-renames", "-z", "HEAD", commit)

    def whole(self, commit: str) -> bool:
        """Whether going there needs the app itself to end, and not only the service."""
        return any(WHOLE.fullmatch(p) for p in self.changes(commit))

    # --- a copy to try it in ------------------------------------------------------------------------------

    def add_try(self, at: Path, commit: str) -> None:
        self.git("worktree", "add", "--detach", "--quiet", "--force", str(at), commit, limit=FETCH_S)

    def forget_tries(self) -> None:
        """What git keeps of copies whose folder is gone."""
        self.git("worktree", "prune")

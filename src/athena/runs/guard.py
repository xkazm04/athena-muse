"""The person's repository, kept as it was while something of a run works in a copy of it.

A working copy shares the repository's git folder with the person's checkout, so what is written there runs
at their next command: a hook, an alias, a filter, `core.hooksPath`, another remote address. What git reads
from that folder is taken down before anything runs and put back after it, and kept on disk in Athena's own
folder meanwhile, for the next start to put back when the daemon dies.

Covered: `config` (a branch's own `branch.*` settings stay, except a remote given as an address),
`config.worktree` and `commondir` of the repository and of each working copy it had, `hooks/`, `info/`,
`remotes/`, `branches/`, the same of each submodule's git folder, and the files an `include.path` or
`core.hooksPath` of the person's names inside the git folder. Not covered: the person's global and system
git settings, files outside the git folder (hooks kept in the checkout, an included file beside it), the
state of a rebase under way, and git folders of submodules and copies made while the run worked."""

from __future__ import annotations

import base64
import contextlib
import json
import os
import stat
import tempfile
import threading
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import Any

from athena.openwork.reader import redact
from athena.runs.git import Git, GitError, _is_link, delete_tree

#: What is named of what was put back: how many, and how long each.
NAMES_MAX, NAME_CHARS = 40, 200
#: A file of the git folder larger than this is not held: nothing git reads there comes near it.
_BIG = 4 * 1024 * 1024
_CONFIGS = ("config", "config.worktree")
_FOLDERS = ("hooks", "info", "remotes", "branches")
#: Written by git's own upkeep, never run.
_UPKEEP = frozenset({"info/refs"})


class NotRestored(GitError):
    """What was changed in the repository could not be put back."""


@dataclass(frozen=True)
class _File:
    data: bytes  # of a link, where it leads
    mode: int
    link: bool = False


Settings = dict[str, list[str | None]]


@dataclass
class Snapshot:
    common: Path
    folders: list[str] = field(default_factory=list)  # every file under one, new ones included
    singles: list[str] = field(default_factory=list)  # one file, there or not
    files: dict[str, _File] = field(default_factory=dict)
    settings: dict[str, Settings] = field(default_factory=dict)  # the config files among them


def common_of(top: Path) -> Path:
    """The git folder a checkout shares with its working copies, read from the files: no git command runs
    in a repository whose settings may be planted."""
    dot = top / ".git"
    if dot.is_dir():
        return dot.resolve()
    with contextlib.suppress(OSError):
        gitdir = (top / dot.read_text(encoding="utf-8").partition("gitdir:")[2].strip()).resolve()
        shared = gitdir / "commondir"
        if not shared.is_file():
            return gitdir
        return (gitdir / shared.read_text(encoding="utf-8").strip()).resolve()
    raise GitError("that folder is not a git repository")


# --- reading -------------------------------------------------------------------------------------------


def _read(path: Path) -> _File | None:
    """A file or a link as it is; None when there is neither. Too large a file is its size alone."""
    try:
        if path.is_symlink():
            return _File(os.readlink(path).encode("utf-8", "surrogateescape"), 0, link=True)
        found = path.stat()
        if not stat.S_ISREG(found.st_mode):
            return None
        data = path.read_bytes() if found.st_size <= _BIG else f"size {found.st_size}".encode()
        return _File(data, found.st_mode)
    except FileNotFoundError:
        return None


def _under(common: Path, folder: str) -> list[str]:
    """The files under a folder, links as themselves; nothing when the folder is a link."""
    out: list[str] = []
    left = [folder]
    while left:
        rel = left.pop()
        if _is_link(common / rel) or not (common / rel).is_dir():
            continue
        for entry in os.scandir(common / rel):
            name = f"{rel}/{entry.name}"
            if entry.is_dir(follow_symlinks=False) and not os.path.isjunction(entry.path):
                left.append(name)
            elif name not in _UPKEEP:
                out.append(name)
    return out


def _gitdirs(common: Path) -> list[str]:
    """The git folders under `modules`, submodules of submodules included."""
    out: list[str] = []
    left = ["modules"]
    while left:
        rel = left.pop()
        if _is_link(common / rel) or not (common / rel).is_dir():
            continue
        if (common / rel / "HEAD").is_file():
            out.append(rel)
            left.append(f"{rel}/modules")
            continue
        left += [f"{rel}/{e.name}" for e in os.scandir(common / rel) if e.is_dir(follow_symlinks=False)]
    return out


def _inside(common: Path, path: Path) -> str | None:
    with contextlib.suppress(ValueError, OSError):
        rel = path.resolve().relative_to(common).as_posix()
        return rel if rel != "." else None
    return None


def _single(git: Git, shot: Snapshot, rel: str) -> None:
    """Takes down one file that may or may not be there."""
    if rel in shot.singles:
        return
    shot.singles.append(rel)
    found = _read(shot.common / rel)
    if found is not None:
        shot.files[rel] = found
    if PurePosixPath(rel).name in _CONFIGS:
        shot.settings[rel] = git.settings(shot.common / rel) if found is not None else {}


def take(git: Git, top: Path) -> Snapshot:
    common = common_of(top)
    shot = Snapshot(common)
    roots = ["", *[f"{m}/" for m in _gitdirs(common)]]
    for root in roots:
        for name in _CONFIGS:
            _single(git, shot, f"{root}{name}")
        shot.folders += [f"{root}{name}" for name in _FOLDERS if not _is_link(common / f"{root}{name}")]
    _single(git, shot, "commondir")
    if (common / "worktrees").is_dir():
        for one in (common / "worktrees").iterdir():
            if _made(one):  # else git is just making it for another run: taken down so, it would be undone
                join(git, shot, one)
    for rel, held in list(shot.settings.items()):
        for key, values in held.items():
            included = key == "include.path" or (key.startswith("includeif.") and key.endswith(".path"))
            for value in values:
                if value is None or not (included or key == "core.hookspath"):
                    continue
                base = (common / rel).parent if included else top
                found = _inside(common, base / os.path.expanduser(value))
                if found is None:
                    continue
                if included:
                    _single(git, shot, found)
                elif found not in shot.folders:
                    shot.folders.append(found)
    for folder in shot.folders:
        for rel in _under(common, folder):
            if (read := _read(common / rel)) is not None:
                shot.files[rel] = read
    return shot


def _made(gitdir: Path) -> bool:
    with contextlib.suppress(OSError):
        return bool((gitdir / "commondir").read_bytes().strip())
    return False


def join(git: Git, shot: Snapshot, gitdir: Path) -> None:
    """Takes down what git reads of one working copy's own folder."""
    rel = _inside(shot.common, gitdir)
    if rel is not None and rel.startswith("worktrees/"):
        _single(git, shot, f"{rel}/commondir")
        _single(git, shot, f"{rel}/config.worktree")


# --- putting back --------------------------------------------------------------------------------------


def _gone(common: Path, rel: str) -> bool:
    """Whether the working copy or submodule a file belonged to is no longer there: nothing is made
    again for it."""
    parts = rel.split("/")
    if parts[0] == "worktrees" and len(parts) > 2:
        return not os.path.isdir(common / "worktrees" / parts[1])
    if parts[0] == "modules":
        return not os.path.isdir(common / os.path.dirname(rel.rsplit("/hooks/", 1)[0]))
    return False


def _unlink_parents(common: Path, rel: str) -> None:
    """A folder on the way that became a link is removed as a link: nothing behind it is written."""
    at = common
    for part in rel.split("/")[:-1]:
        at = at / part
        if _is_link(at):
            delete_tree(at)


def _write(common: Path, rel: str, kept: _File | None) -> None:
    path = common / rel
    _unlink_parents(common, rel)
    if os.path.lexists(path):
        if _is_link(path) or path.is_dir():
            delete_tree(path)
        else:
            os.chmod(path, stat.S_IWRITE | stat.S_IREAD)
            path.unlink()
    if kept is None:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    if kept.link:
        os.symlink(kept.data.decode("utf-8", "surrogateescape"), path)
        return
    if len(kept.data) < 32 and kept.data.startswith(b"size "):
        raise NotRestored("a file too large to hold was changed")
    path.write_bytes(kept.data)
    os.chmod(path, kept.mode)


def _set_aside(common: Path, rel: str, aside: Path) -> None:
    found = _read(common / rel)
    if found is None:
        return
    to = aside / rel
    to.parent.mkdir(parents=True, exist_ok=True)
    to.write_bytes(found.data)


def _goes_back(key: str, before: Settings, after: Settings) -> bool:
    """Whether a changed setting is put back. A branch's own settings run nothing and the person may make
    a branch meanwhile; one that names a remote by its address would send a push elsewhere."""
    if not key.startswith("branch."):
        return True
    if not key.endswith((".remote", ".pushremote")):
        return False
    names = {k[len("remote.") : k.rindex(".")] for k in [*before] if k.startswith("remote.")}
    return any(v is not None and v not in names and any(c in v for c in ":/\\") for v in after.get(key, []))


def _config(git: Git, shot: Snapshot, rel: str, aside: Path | None) -> list[str]:
    path, before, kept = shot.common / rel, shot.settings[rel], shot.files.get(rel)
    now = _read(path)
    if now == kept:
        return []
    prefix = "" if rel == "config" else f"{rel}: "
    try:
        if now is None or now.link:
            raise GitError("not a file")
        after = git.settings(path)
    except GitError:
        _write(shot.common, rel, kept)  # gone or unreadable: the file as it was
        return [rel] if before else []
    keys = [
        k
        for k in dict.fromkeys([*before, *after])
        if before.get(k) != after.get(k) and _goes_back(k, before, after)
    ]
    if not keys:
        return []
    if aside is not None:
        _set_aside(shot.common, rel, aside)
    for key in keys:
        git.set_setting(path, key, before.get(key, []), held=key in after)
    if kept is None and not git.settings(path):
        _write(shot.common, rel, None)
    return [f"{prefix}{key}" for key in keys]


def _named(name: str) -> str:
    return "".join(c if c.isprintable() else "?" for c in redact(name))[:NAME_CHARS]


def put_back(git: Git, shot: Snapshot, aside: Path | None = None) -> list[str]:
    """Makes what git reads of the repository what it was, and answers what had changed, by name. With
    `aside` (after a restart) a file that was added or changed is moved there first: the person may have
    written it since."""
    common = shot.common
    out: list[str] = []
    try:
        now = [rel for folder in shot.folders for rel in _under(common, folder)]
        for folder in shot.folders:
            if _is_link(common / folder):
                delete_tree(common / folder)
                (common / folder).mkdir()
                out.append(folder)
        others = [r for r in dict.fromkeys([*shot.singles, *shot.files, *now]) if r not in shot.settings]
        # `commondir` first: it says where git looks for everything else
        for rel in sorted(others, key=lambda r: PurePosixPath(r).name != "commondir"):
            kept = shot.files.get(rel)
            if _gone(common, rel) or _read(common / rel) == kept:
                continue
            if aside is not None:
                _set_aside(common, rel, aside)
            _write(common, rel, kept)
            out.append(rel)
        for rel in shot.settings:
            if not _gone(common, rel):
                out += _config(git, shot, rel, aside)
    except (OSError, GitError) as e:
        raise NotRestored(f"a setting or file could not be put back ({type(e).__name__})") from e
    return [_named(n) for n in dict.fromkeys(out)][:NAMES_MAX]


# --- on disk -------------------------------------------------------------------------------------------


def save(shot: Snapshot, at: Path) -> None:
    body = {
        "common": str(shot.common),
        "folders": shot.folders,
        "singles": shot.singles,
        "files": {
            rel: [base64.b64encode(f.data).decode("ascii"), f.mode, f.link] for rel, f in shot.files.items()
        },
        "settings": shot.settings,
    }
    at.parent.mkdir(parents=True, exist_ok=True)
    fd, part = tempfile.mkstemp(dir=at.parent, suffix=".part")
    with os.fdopen(fd, "w", encoding="utf-8") as out:
        json.dump(body, out)
    os.replace(part, at)


def load(at: Path) -> Snapshot:
    body: dict[str, Any] = json.loads(at.read_text(encoding="utf-8"))
    for rel in [*body["folders"], *body["singles"], *body["files"], *body["settings"]]:
        path = PurePosixPath(rel)
        if path.is_absolute() or ".." in path.parts or ":" in rel or "\\" in rel:
            raise ValueError("a path outside the repository")
    files = {rel: _File(base64.b64decode(d), m, link) for rel, (d, m, link) in body["files"].items()}
    return Snapshot(Path(body["common"]), body["folders"], body["singles"], files, body["settings"])


# --- one baseline a repository -------------------------------------------------------------------------


@dataclass
class _Shared:
    shot: Snapshot
    held: int = 0
    found: dict[str, None] = field(default_factory=dict)  # everything put back since it was taken


class Guards:
    """A run and a merge check may work on one repository at once. They share the state taken before the
    first of them, so neither takes down what the other's commands wrote as the person's own."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._repos: dict[str, _Shared] = {}

    @contextlib.contextmanager
    def still(self) -> Iterator[None]:
        """Nothing is put back meanwhile: git writes a repository's settings anew when it takes a branch
        away, and another run's would find them locked."""
        with self._lock:
            yield

    def open(self, git: Git, top: Path, keep: Path, own: Path | None = None) -> Hold:
        with self._lock:
            key = os.path.normcase(str(common_of(top)))
            shared = self._repos.get(key)
            if shared is None:
                shared = _Shared(take(git, top))
            hold = Hold(self, git, key, shared, keep)
            if own is not None:
                join(git, shared.shot, own)
            save(shared.shot, keep)  # on disk before anything runs
            shared.held += 1
            self._repos[key] = shared
            return hold

    def settle(self, git: Git, top: Path) -> None:
        """Before Athena's own git works in the person's checkout while something of a run is at work
        there: what it wrote is put back first."""
        with self._lock:
            shared = self._repos.get(os.path.normcase(str(common_of(top))))
            if shared is not None:
                shared.found.update(dict.fromkeys(put_back(git, shared.shot)))


class Hold:
    def __init__(self, guards: Guards, git: Git, key: str, shared: _Shared, keep: Path) -> None:
        self._guards, self._git, self._key, self._shared, self._keep = guards, git, key, shared, keep

    def join(self, gitdir: Path) -> None:
        with self._guards._lock:
            join(self._git, self._shared.shot, gitdir)
            save(self._shared.shot, self._keep)

    def back(self) -> list[str]:
        """Puts back what changed; answers everything put back since the baseline was taken."""
        with self._guards._lock:
            self._shared.found.update(dict.fromkeys(put_back(self._git, self._shared.shot)))
            return list(self._shared.found)[:NAMES_MAX]

    def close(self) -> list[str]:
        """`back`, and lets go. When something cannot be put back the file on disk stays, for the next
        start to try again."""
        with self._guards._lock:
            try:
                found = self.back()
                with contextlib.suppress(OSError):
                    self._keep.unlink()
                return found
            finally:
                self._shared.held -= 1
                if self._shared.held <= 0:
                    self._guards._repos.pop(self._key, None)

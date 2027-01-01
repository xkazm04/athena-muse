"""The files a page is given, read by Athena's own code (ADR 0240): from git at one commit, or from the
working folder where the page says so. Every byte of them may be anybody's.

Names are walked and compared one by one, never joined into a path that the system resolves, so no `..`, short
name or other spelling leads anywhere. A link, a junction, a second name of another file, a device and what
hides are left out. What looks like a key inside a file is held back. A file that is left out is named, with
why. Nothing is written anywhere, and nothing is read unless a window asks."""

from __future__ import annotations

import csv
import io
import json
import os
import stat
import threading
from collections import OrderedDict
from collections.abc import Callable, Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from functools import partial
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING, Any

from athena import clock
from athena.codes import Said, said
from athena.contracts import FRONT_FILES_MAX, FRONT_READ_MAX
from athena.errors import ApiError
from athena.frontpage import declared
from athena.frontpage.declared import Wanted
from athena.openwork import store as roadmaps
from athena.openwork import versions
from athena.openwork.reader import HELD_BACK, TooSlow, redact_long, secret_name
from athena.runs.git import Git, GitError
from athena.runs.store import Run, RunTable

if TYPE_CHECKING:
    from athena.app import Daemon

#: Folders a `*` does not look into: what programs bring and leave behind.
_PASSED = frozenset({"node_modules", "__pycache__", "venv"})
#: How many names of a folder are looked at for one page, all its paths together.
NAMES_MAX = 20_000
#: So long the files of one look are searched for keys. A file whose turn comes later is left out.
SEARCH_MS = 4000
#: So many files of a folder are opened at once: each waits for the disk and for what guards it.
OPEN_AT_ONCE = 8
#: What of the files was worked out already is kept, up to so many signs of it.
KEPT_MAX = 24 * 1024 * 1024
#: Windows: this entry is another name for something else (a symbolic link, a junction), which a place in a
#: cloud folder is not.
_OTHER_NAME = 0x20000000
_HIDDEN = 0x2
#: Windows: its words are not on the disk; opening it would fetch them (`openwork.reader`).
_AWAY = 0x1000 | 0x40000 | 0x400000


@dataclass(frozen=True)
class Left:
    path: str
    why: Said


@dataclass
class Found:
    files: dict[str, str] = field(default_factory=dict)  # path -> what it holds, as JSON text in ASCII
    left: list[Left] = field(default_factory=list)
    commit: str = ""  # the commit the files of git are of
    waiting: bool = False  # it is of finished work that has not gone into the project
    problem: Said | None = None  # nothing of the folder could be read

    @property
    def held_back(self) -> list[str]:
        """The files in which something looked like a key and is not in what the page is given."""
        return [path for path, text in self.files.items() if HELD_BACK in text]


@dataclass(frozen=True)
class _Seen:
    """One file before it is opened: what it is kept under, how large it is and how its bytes are had."""

    path: str
    key: tuple[Any, ...]
    size: int
    at: Path | None  # None: git holds it, under `key[1]`


class _Bad(Exception):
    def __init__(self, code: str, **values: str | int) -> None:
        self.why = said(f"front.left.{code}", **values)


# --- what a file holds -----------------------------------------------------------------------------------


def _no_number(word: str) -> Any:
    raise ValueError(word)


def _cleaned(value: Any, clean: Callable[[str], str]) -> Any:
    """The value with each word of it cleaned, and held back what stands under the name of a key."""
    if isinstance(value, str):
        return clean(value)
    if isinstance(value, list):
        return [_cleaned(one, clean) for one in value]
    if not isinstance(value, dict):
        return value
    out: dict[Any, Any] = {}
    for key, one in value.items():
        if isinstance(one, str) and isinstance(key, str):
            # as a line of a file would say it, without what would end its quotes
            inside = one[:200].translate({ord(c): "x" for c in "\"'\n\r"})
            line = f'{key[-100:]}: "{inside}"'
            if clean(line) != line and clean(one) == one:
                one = HELD_BACK
        out[clean(key) if isinstance(key, str) else key] = _cleaned(one, clean)
    return out


def _lines(text: str) -> list[Any]:
    out = []
    lines = text.split("\n")
    for n, line in enumerate(lines, 1):
        if not line.strip():
            continue
        try:
            out.append(json.loads(line, parse_constant=_no_number))
        except ValueError:
            if n == len(lines) and out:  # it is being written right now
                break
            raise _Bad("jsonl", line=n) from None
    return out


def worked(raw: bytes, suffix: str, go_on: Callable[[], bool]) -> str:
    """What a file holds, as JSON text in ASCII. Raises _Bad with why it cannot be given."""
    if b"\x00" in raw:
        raise _Bad("text")
    try:
        text = raw.decode("utf-8-sig").replace("\r\n", "\n")
    except UnicodeDecodeError:
        raise _Bad("text") from None

    def clean(words: str) -> str:
        return redact_long(words, go_on)

    try:
        value: Any
        if suffix in (".md", ".txt"):
            value = clean(text)
        elif suffix == ".csv":
            value = _cleaned(list(csv.DictReader(io.StringIO(text, newline=""))), clean)
        elif suffix == ".jsonl":
            value = _cleaned(_lines(text), clean)
        else:
            value = _cleaned(json.loads(text, parse_constant=_no_number), clean)
        return json.dumps(value, allow_nan=False, separators=(",", ":"))
    except TooSlow:
        raise _Bad("slow") from None
    except csv.Error:
        raise _Bad("csv") from None
    except (ValueError, RecursionError):  # no JSON, a number past every number, or nested without end
        raise _Bad("csv" if suffix == ".csv" else "json") from None


class _Kept:
    """What was worked out of files lately, the least used going first."""

    def __init__(self, most: int = KEPT_MAX) -> None:
        self._most, self._held, self._lock = most, 0, threading.Lock()
        self._rows: OrderedDict[tuple[Any, ...], str | Said] = OrderedDict()

    def get(self, key: tuple[Any, ...]) -> str | Said | None:
        with self._lock:
            if key in self._rows:
                self._rows.move_to_end(key)
            return self._rows.get(key)

    def put(self, key: tuple[Any, ...], what: str | Said) -> None:
        def size(one: str | Said) -> int:
            return len(one) if isinstance(one, str) else 0

        with self._lock:
            self._held += size(what) - size(self._rows.get(key, ""))
            self._rows[key] = what
            while self._held > self._most or len(self._rows) > 4 * FRONT_FILES_MAX:
                self._held -= size(self._rows.popitem(last=False)[1])


_kept = _Kept()


# --- the working folder ------------------------------------------------------------------------------------


def _other(at: os.stat_result) -> bool:
    """Whether the entry is no file or folder of its own, but a name for something else."""
    tag = getattr(at, "st_reparse_tag", 0)
    return (
        stat.S_ISLNK(at.st_mode) or bool(tag & _OTHER_NAME) or (stat.S_ISREG(at.st_mode) and at.st_nlink > 1)
    )


class _Names:
    """The names in the folders of one look, each folder listed once, and no more than `NAMES_MAX` of them."""

    def __init__(self) -> None:
        self._left = NAMES_MAX
        self._listed: dict[Path, list[str]] = {}

    def of(self, folder: Path) -> list[str]:
        if folder not in self._listed:
            names: list[str] = []
            try:
                with os.scandir(folder) as entries:
                    for entry in entries:
                        if self._left <= 0:
                            break
                        self._left -= 1
                        names.append(entry.name)
            except OSError:
                pass
            self._listed[folder] = sorted(names)
        return self._listed[folder]


def _walk(root: Path, wanted: Wanted, names: _Names, left: Callable[[str, str], None]) -> Iterator[_Seen]:
    """The files one path of the page names in the folder. `left` is told of each that is not given."""
    here: list[tuple[Path, str]] = [(root, "")]
    for n, part in enumerate(wanted.parts, 1):
        last, there = n == len(wanted.parts), list[tuple[Path, str]]()
        for folder, before in here:
            for name in names.of(folder):
                if not declared.fits(part, name):
                    continue
                path, at = f"{before}{name}", folder / name
                starred = part != name
                if starred and (declared.hidden(name) or name in _PASSED):
                    continue
                try:
                    found = os.lstat(at)
                except OSError:
                    left(path, "unreadable")
                    continue
                marks = getattr(found, "st_file_attributes", 0)
                if not (stat.S_ISREG if last else stat.S_ISDIR)(found.st_mode) and not _other(found):
                    continue  # a folder named like a file, a pipe, a device
                if secret_name(name):
                    left(path, "secret")
                elif _other(found):
                    left(path, "link")
                elif marks & _HIDDEN:
                    left(path, "hidden")
                elif not last:
                    there.append((at, f"{path}/"))
                elif marks & _AWAY:
                    left(path, "away")
                else:
                    key = ("folder", str(at), found.st_mtime_ns, found.st_size, found.st_ino)
                    yield _Seen(path, key, found.st_size, at)
        here = there


def _open(root: Path, one: _Seen) -> bytes:
    """The bytes of a file that was looked at a moment ago, if it is still that one, in the folder."""
    assert one.at is not None
    flags = (
        os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
    )
    try:
        real = one.at.resolve(strict=True)
        if os.path.normcase(real) != os.path.normcase(root / one.path):
            raise _Bad("link")
        handle = os.open(one.at, flags)
    except OSError:
        raise _Bad("unreadable") from None
    with os.fdopen(handle, "rb") as f:
        now = os.fstat(f.fileno())
        if not stat.S_ISREG(now.st_mode) or (now.st_ino, now.st_size) != (one.key[4], one.size):
            raise _Bad("unreadable")  # another one by now: the next look reads that
        try:
            return f.read(one.size)
        except OSError:
            raise _Bad("unreadable") from None


class _Facts:
    """What git said about commits that are there: it never says otherwise, so it is asked once."""

    def __init__(self, most: int = 16) -> None:
        self._most, self._lock, self._rows = most, threading.Lock(), OrderedDict[tuple[Any, ...], Any]()

    def of[T](self, key: tuple[Any, ...], ask: Callable[[], T]) -> T:
        with self._lock:
            if key in self._rows:
                self._rows.move_to_end(key)
                return self._rows[key]  # type: ignore[no-any-return]
        found = ask()
        with self._lock:
            self._rows[key] = found
            while len(self._rows) > self._most:
                self._rows.popitem(last=False)
        return found


_facts = _Facts()


# --- git ---------------------------------------------------------------------------------------------------


def _stands(daemon: Daemon, space_id: str, git: Git, top: Path) -> tuple[str, bool]:
    """The commit a page is shown: of the newest finished piece that waits and that the checks passed, else of
    the branch the project stands on. And whether it waits."""
    here, branch = git.head(top)
    word = roadmaps.word(daemon, space_id)
    home = word["branch"] if word else versions.main_of(daemon, space_id, git, top, branch) or branch
    if home is not None and home != branch and home not in git.branches(top):
        home = branch
    tip = here if home in (None, branch) else git.tip_of(top, str(home))
    for run in RunTable(daemon.store).of_space(space_id):
        if run.status != "review" or not _passed(run) or run.place.get("repo") != str(top):
            continue
        if home is not None and run.place.get("base_branch") != home:
            continue
        head = run.place["head"]
        if _facts.of(("open", str(top), tip, head), partial(_outside, git, top, tip, head)):
            return head, True
    return tip, False


def _outside(git: Git, top: Path, tip: str, head: str) -> bool:
    """Whether a commit is there and the branch does not hold it."""
    return git.has(top, head) and not git.holds(top, tip, head)


def _passed(run: Run) -> bool:
    """Whether its checks passed on the work as it is now: there were some, and it was not moved since."""
    checks = run.body.get("checks", [])
    return (
        bool(run.place.get("head") and checks and all(c["ok"] for c in checks))
        and "unchecked" not in run.place
    )


def _in_git(
    git: Git, top: Path, commit: str, inside: str, wanted: Sequence[Wanted], left: Callable[[str, str], None]
) -> Iterator[_Seen]:
    """The files the page names in a commit, by path. `inside`: where in the repository the project's folder
    is, "" or ending in a slash."""
    firm = {inside + _firm(w.parts) for w in wanted}
    under = sorted(firm) if "" not in firm else []
    held = _facts.of(("held", str(top), commit, *under), lambda: git.held(top, commit, under))
    for one in wanted:
        told = False
        for path in sorted(held):
            if not path.startswith(inside):
                continue
            own = path[len(inside) :]
            names = own.split("/")
            if len(names) != len(one.parts) or not all(map(declared.fits, one.parts, names)):
                continue
            if any(
                declared.hidden(x) or x in _PASSED
                for x, part in zip(names, one.parts, strict=True)
                if x != part
            ):
                continue
            mode, sha, size = held[path]
            if mode == "160000":
                continue
            told = True
            if any(map(secret_name, names)):
                left(own, "secret")
            elif mode == "120000":
                left(own, "link")
            else:
                yield _Seen(own, ("git", sha, PurePosixPath(own).suffix.lower()), size, None)
        if not told:
            left(one.path, "missing" if one.literal else "nothing")


def _firm(parts: Sequence[str]) -> str:
    """What of a path stands before its first star: what git is asked for."""
    out = []
    for part in parts:
        if "*" in part:
            break
        out.append(part)
    return "/".join(out)


# --- both together -----------------------------------------------------------------------------------------


def look(daemon: Daemon, space_id: str, wanted: list[Wanted]) -> Found:
    """What the page is given of the project's files now. It never raises for what is in them: what cannot be
    read is left out and named, and a folder that is not there is the one problem told."""
    out = Found()
    seen: dict[str, _Seen] = {}
    gone: dict[str, Said] = {}

    def left(path: str, code: str) -> None:
        gone.setdefault(path, said(f"front.left.{code}"))

    folder = roadmaps.folder_of(daemon, space_id)
    if folder is None:
        out.problem = said("front.no_folder")
        return out
    git: Git | None = None
    top = folder
    of_git = [w for w in wanted if not w.folder]
    try:
        git, top = daemon.runs.folder(space_id)
        out.commit, out.waiting = _stands(daemon, space_id, git, top)
        root = folder.resolve()
        inside = root.relative_to(top.resolve()).as_posix()
        prefix = "" if inside == "." else f"{inside}/"
        if of_git:
            for one in _in_git(git, top, out.commit, prefix, of_git, left):
                seen.setdefault(one.path, one)
    except ApiError as e:
        out.problem = Said(e.reason, e.code) if e.code else said("front.left.unreadable")
    except (GitError, ValueError, OSError):  # no commit yet, or git does not answer
        out.problem = said("openwork.versions.stuck")
    if folder.is_dir():
        root, names = folder.resolve(), _Names()
        for want in wanted:
            if not want.folder:
                continue
            before = len(seen) + len(gone)
            for one in _walk(root, want, names, left):
                seen.setdefault(one.path, one)
            if len(seen) + len(gone) == before and want.path not in seen:
                left(want.path, "missing" if want.literal else "nothing")
    taken = _within(list(seen.values()), gone)
    _read(git, top, folder, taken, out.files, gone)
    out.left = [Left(path, why) for path, why in gone.items() if path not in out.files]
    return out


def _within(seen: list[_Seen], gone: dict[str, Said]) -> list[_Seen]:
    """What fits into the two limits, in the order the page names it; the rest is left out."""
    out: list[_Seen] = []
    room = FRONT_READ_MAX
    for one in seen:
        if len(out) >= FRONT_FILES_MAX:
            gone[one.path] = said("front.left.many", n=FRONT_FILES_MAX)
        elif one.size > room:
            gone[one.path] = said("front.left.large", n=FRONT_READ_MAX // (1024 * 1024))
        else:
            out.append(one)
            room -= one.size
    return out


def _read(
    git: Git | None, top: Path, folder: Path, taken: list[_Seen], files: dict[str, str], gone: dict[str, Said]
) -> None:
    fresh = [one for one in taken if _kept.get(one.key) is None]
    try:
        of_git = git.blobs(top, [one.key[1] for one in fresh if one.at is None]) if git else {}
    except GitError:
        of_git = {}
    until = clock.monotonic_ms() + SEARCH_MS
    lie = [one for one in fresh if one.at is not None]
    of_disk: dict[str, bytes | _Bad] = {}
    if lie:
        root = folder.resolve()

        def opened(one: _Seen) -> bytes | _Bad:
            try:
                return _open(root, one)
            except _Bad as e:
                return e

        with ThreadPoolExecutor(OPEN_AT_ONCE) as pool:
            of_disk = dict(zip((one.path for one in lie), pool.map(opened, lie), strict=True))
    for one in taken:
        what = _kept.get(one.key)
        if what is None:
            try:
                raw = of_git.get(one.key[1]) if one.at is None else of_disk.get(one.path)
                if raw is None:
                    raise _Bad("unreadable")
                if isinstance(raw, _Bad):
                    raise raw
                suffix = PurePosixPath(one.path).suffix.lower()
                what = worked(raw, suffix, lambda: clock.monotonic_ms() < until)
            except _Bad as e:
                what = e.why
            if not isinstance(what, Said) or what.code["code"] != "front.left.unreadable":
                _kept.put(one.key, what)
        if isinstance(what, Said):
            gone[one.path] = what
        else:
            files[one.path] = what

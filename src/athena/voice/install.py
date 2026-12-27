"""Putting a side's files on this computer, and telling whether they are there and whole.

A download starts only when the person asks for it (`start`). It goes to its pinned address over https,
is cut off past its pinned size, and is used only when its SHA-256 is the pinned one. Everything happens
in a folder of its own beside the real one; the real one appears by a single rename once the unpacked
files match and the program starts, so there is never half of it. A cancel or a failure deletes that
folder.

What a side is right now is read from its files each time (`side`): the list of files is compared with
the last look, and when anything moved they are hashed again and the program is started once. Nothing
that says "installed" is stored.

The parts a window runs by itself (`live.py`, ADR 0112) come and are looked at the same way, in a folder
of their own. No program is among their files, so none is started: their hash is all there is to check.
"""

from __future__ import annotations

import hashlib
import logging
import os
import shutil
import tarfile
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, contextmanager
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import IO, Any, cast

from athena.contracts import VoiceSide, VoiceState
from athena.errors import ApiError
from athena.voice.children import ChildFailure, Children, delete_folder
from athena.voice.manifest import MIB, Download, Package, VoicePart, package

log = logging.getLogger(__name__)

CHUNK = 256 * 1024
SOCKET_S = 30.0
TRIAL_S = 30.0
#: Of the whole bar, what the downloads fill; unpacking and checking fill the rest.
DOWNLOADED = 80
FREE_SPARE = 100 * MIB

NAMES: dict[VoicePart, str] = {"hear": "Hearing", "speak": "Speaking"}
NOT_HERE = "{name} on this computer can only be downloaded on Windows for now."
NO_FOLDER = "This Athena keeps nothing on the disk, so it has nowhere to put a download."
OTHER_SIZE = (
    "This download is {size} MB, not the size you were shown, so nothing was downloaded. Look at it again "
    "and choose Download if that is fine."
)
NO_ADDRESS = "Athena has no address to download this from yet."
CHANGED = "Its files are not as they were downloaded. Download them again."
WONT_START = (
    "Its program does not start on this computer. Installing Microsoft's Visual C++ Redistributable (x64) "
    "usually fixes that; then download it again."
)


class InstallFailure(Exception):
    """A download that did not finish. Its text is plain words for the screen."""


class Cancelled(Exception):
    """The person pressed Cancel, or Athena is closing."""


Fetch = Callable[[str], AbstractContextManager[IO[bytes]]]


class _HttpsOnly(urllib.request.HTTPRedirectHandler):
    """The release pages answer with the address of their file store: followed over https only."""

    def redirect_request(self, req: Any, fp: Any, code: int, msg: str, headers: Any, newurl: str) -> Any:
        if not newurl.lower().startswith("https://"):
            raise InstallFailure("The download was sent to an address that is not secure, so it was stopped.")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


@contextmanager
def fetch_https(url: str) -> Iterator[IO[bytes]]:
    if not url.startswith("https://"):
        raise InstallFailure("The download's address is not secure, so it was not opened.")
    opener = urllib.request.build_opener(_HttpsOnly)
    request = urllib.request.Request(url, headers={"User-Agent": "athena"})
    with opener.open(request, timeout=SOCKET_S) as reply:
        yield cast("IO[bytes]", reply)


def _sha256(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def _files(folder: Path) -> list[tuple[str, int, int]]:
    """Every file below `folder`: its path in the folder, its size and when it was last written."""
    out = []
    for at, _, names in os.walk(folder):
        for name in names:
            path = Path(at, name)
            stat = path.stat()
            out.append((path.relative_to(folder).as_posix(), stat.st_size, stat.st_mtime_ns))
    return sorted(out)


def tree_digest(folder: Path) -> str:
    """One hash over every file below `folder`, by path and content: a file more, less or changed shows."""
    whole = hashlib.sha256()
    for name, _, _ in _files(folder):
        whole.update(f"{name}\0{_sha256(folder / name)}\n".encode())
    return whole.hexdigest()


def _inside(name: str) -> PurePosixPath:
    """An archive entry's path, refused when it could land outside the folder it is unpacked into."""
    path = PurePosixPath(name)
    parts = [p for p in path.parts if p != "."]
    if path.is_absolute() or not parts or any(p == ".." or ":" in p or "\\" in p or "\0" in p for p in parts):
        raise InstallFailure("The download holds a file with an unsafe name, so it was not unpacked.")
    return PurePosixPath(*parts)


def unpack(archive: Path, what: Download, into: Path, keep_on: Callable[[int], None]) -> None:
    """Writes the wanted files of `archive` into `into`. Every entry's name is checked, wanted or not;
    only plain files are written (never a link), and never more than is expected. `keep_on` is told the
    bytes written and raises to stop."""

    def wanted(name: str) -> PurePosixPath | None:
        path = _inside(name)
        try:
            rel = path.relative_to(what.root)
        except ValueError:
            return None
        return rel if rel.parts and rel.parts[0] in what.keep else None

    def write(rel: PurePosixPath, source: IO[bytes]) -> None:
        target = into.joinpath(*rel.parts)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as f:  # never over a file already unpacked
            while chunk := source.read(CHUNK):
                f.write(chunk)
                keep_on(len(chunk))

    if what.kind == "zip":
        with zipfile.ZipFile(archive) as z:
            for info in z.infolist():
                rel = wanted(info.filename)
                if rel is not None and not info.is_dir():
                    with z.open(info) as source:
                        write(rel, source)
        return
    with tarfile.open(archive, "r|bz2") as tar:
        for member in tar:
            rel = wanted(member.name)
            keep_on(0)
            if rel is None or member.isdir():
                continue
            held = tar.extractfile(member) if member.isreg() else None
            if held is None:
                raise InstallFailure("The download holds a link in place of a file, so it was not unpacked.")
            write(rel, held)


@dataclass
class _Job:
    percent: int = 0
    cancel: threading.Event = field(default_factory=threading.Event)
    done: threading.Event = field(default_factory=threading.Event)


class Installer:
    """`root` holds one folder for each of `parts`, and nothing else for long (None = nothing on disk).
    `changed` is told whenever what `side` answers may have changed."""

    def __init__(
        self,
        root: Path | None,
        children: Children,
        changed: Callable[[], None],
        *,
        parts: tuple[VoicePart, ...] = ("hear", "speak"),
        fetch: Fetch = fetch_https,
        package_of: Callable[[VoicePart], Package | None] = package,
    ) -> None:
        self.root = root
        self.parts = parts
        self._children = children
        self._changed = changed
        self._fetch = fetch
        self._package_of = package_of
        self._lock = threading.Lock()
        self._jobs: dict[VoicePart, _Job] = {}
        self._failed: dict[VoicePart, str] = {}  # why the last download stopped, until the next one
        #: Held while a side's files are looked at or moved; taken before the side's turn, never after.
        self._checking: dict[VoicePart, threading.Lock] = {part: threading.Lock() for part in parts}
        self._seen: dict[VoicePart, tuple[list[tuple[str, int, int]], VoiceState, str]] = {}

    # --- what is there --------------------------------------------------------------------------------

    def pinned(self, side: VoicePart) -> Package | None:
        """What this side downloads on this computer; None where no build is pinned for it."""
        return self._package_of(side)

    def folder(self, side: VoicePart) -> Path:
        assert self.root is not None
        return self.root / side

    def side(self, side: VoicePart) -> VoiceSide:
        """This side's state on this computer, read from its files."""
        pack = self._package_of(side)
        if pack is None:
            return {"engine": "on_device", "state": "absent", "reason": _not_here(side)}
        if self.root is None:
            return {"engine": "on_device", "state": "absent", "reason": NO_FOLDER, "size_mb": pack.size_mb}
        with self._lock:
            job = self._jobs.get(side)
            failed = self._failed.get(side)
        if job is not None:
            size, percent = pack.size_mb, job.percent
            return {"engine": "on_device", "state": "installing", "size_mb": size, "progress": percent}
        state, reason = self._look(side, pack)
        out: VoiceSide = {"engine": "on_device", "state": state}
        if state != "ready":
            out["size_mb"] = pack.size_mb
            why = failed or reason
            if why:
                out["reason"] = why
        return out

    def _look(self, side: VoicePart, pack: Package) -> tuple[VoiceState, str]:
        folder = self.folder(side)
        with self._checking[side]:
            try:
                files = _files(folder)
                if not files:
                    self._seen.pop(side, None)
                    return "absent", ""
                known = self._seen.get(side)
                if known is not None and known[0] == files:
                    return known[1], known[2]
                state, reason = self._check(side, pack, folder)
            except OSError:  # a file held or going away while it is read: look again next time
                return "broken", CHANGED
            self._seen[side] = (files, state, reason)
            return state, reason

    def _check(self, side: VoicePart, pack: Package, folder: Path) -> tuple[VoiceState, str]:
        if tree_digest(folder) != pack.tree:
            return "broken", CHANGED
        if pack.program is None:
            return "ready", ""
        try:
            with self._children.turn(side):
                done = self._children.run(side, [str(folder / pack.program), "--help"], folder, TRIAL_S)
        except ChildFailure:
            return "broken", WONT_START
        return ("ready", "") if done.code == 0 else ("broken", WONT_START)

    # --- downloading ----------------------------------------------------------------------------------

    def start(self, side: VoicePart, size_mb: object) -> None:
        """Begins the download the person agreed to: `size_mb` is the size they were shown, and it must be
        what would come. One already running goes on, and files already whole are left alone."""
        pack = self._package_of(side)
        if pack is None:
            raise ApiError("engine_unavailable", _not_here(side))
        if not pack.offered:
            raise ApiError("engine_unavailable", NO_ADDRESS)
        if self.root is None:
            raise ApiError("engine_unavailable", NO_FOLDER)
        if type(size_mb) is not int or size_mb != pack.size_mb:
            raise ApiError("bad_request", OTHER_SIZE.format(size=pack.size_mb))
        if self.side(side)["state"] == "ready":
            return
        self.root.mkdir(parents=True, exist_ok=True)
        need = pack.room + FREE_SPARE
        if shutil.disk_usage(self.root).free < need:
            raise ApiError(
                "engine_unavailable",
                f"There is not enough room: this needs {need // MIB} MB free on the disk.",
            )
        with self._lock:
            if side in self._jobs:
                return
            job = self._jobs[side] = _Job()
            self._failed.pop(side, None)
        threading.Thread(target=self._run, args=(side, pack, job), name=f"voice-{side}", daemon=True).start()
        self._changed()

    def cancel_or_remove(self, side: VoicePart) -> None:
        """Cancels a running download; with none running, removes the files."""
        with self._lock:
            job = self._jobs.get(side)
            self._failed.pop(side, None)
        if job is not None:
            job.cancel.set()
            job.done.wait(SOCKET_S + 5)
        elif self.root is not None and self.folder(side).exists():
            self._children.stop(side)
            with self._checking[side], self._children.turn(side):
                self._seen.pop(side, None)
                try:
                    self._put_away(self.folder(side))
                except OSError:
                    raise ApiError(
                        "engine_unavailable", "Its files are in use, so they were not removed. Try again."
                    ) from None
        self._changed()

    def close(self) -> None:
        with self._lock:
            jobs = list(self._jobs.values())
        for job in jobs:
            job.cancel.set()
        for job in jobs:
            job.done.wait(5)

    def sweep(self) -> None:
        """Deletes what a download or a recording left behind when Athena was ended in the middle of it."""
        if self.root is None or not self.root.is_dir():
            return
        for left in self.root.iterdir():
            if left.name not in self.parts:
                shutil.rmtree(left, ignore_errors=True)

    @contextmanager
    def scratch(self) -> Iterator[Path]:
        """An empty folder under the voice's own, deleted with all it holds however the caller ends."""
        assert self.root is not None
        base = self.root / "tmp"
        base.mkdir(parents=True, exist_ok=True)
        path = Path(tempfile.mkdtemp(prefix="v", dir=base))
        try:
            yield path
        finally:
            delete_folder(path)

    def _run(self, side: VoicePart, pack: Package, job: _Job) -> None:
        failed: str | None = None
        try:
            self._install(side, pack, job)
        except Cancelled:
            pass
        except InstallFailure as e:
            failed = str(e)
        except (urllib.error.URLError, OSError, tarfile.TarError, zipfile.BadZipFile, EOFError) as e:
            log.warning("the voice download for %s stopped: %s", side, type(e).__name__)
            failed = "The download stopped before it was done. Check the connection and try again."
        except Exception as e:
            log.warning("the voice download for %s failed: %s", side, type(e).__name__)
            failed = "The download could not be finished. Try again."
        finally:
            with self._lock:
                self._jobs.pop(side, None)
                if failed is not None and not job.cancel.is_set():
                    self._failed[side] = failed
            job.done.set()
            self._changed()

    def _install(self, side: VoicePart, pack: Package, job: _Job) -> None:
        assert self.root is not None
        work = Path(tempfile.mkdtemp(prefix=f"new-{side}-", dir=self.root))
        try:
            files = work / "files"
            files.mkdir()
            got = unpacked = 0

            def step(percent: float) -> None:
                if job.cancel.is_set():
                    raise Cancelled
                if int(percent) > job.percent:
                    job.percent = int(percent)
                    self._changed()

            def downloaded(n: int) -> None:
                nonlocal got
                got += n
                step(DOWNLOADED * got / pack.size)

            def written(n: int) -> None:
                nonlocal unpacked
                unpacked += n
                if unpacked > pack.unpacked:
                    raise InstallFailure("The download holds more than it should, so it was not used.")
                step(DOWNLOADED + (99 - DOWNLOADED) * unpacked / pack.unpacked)

            held = [(what, work / f"download{i}") for i, what in enumerate(pack.downloads)]
            for what, path in held:
                self._download(what, path, downloaded)
            for what, path in held:
                if what.kind == "file":
                    os.replace(path, files / what.keep[0])
                    written(what.size)
                else:
                    unpack(path, what, files, written)
                    path.unlink()
            step(99)
            if tree_digest(files) != pack.tree:
                raise InstallFailure("The download did not unpack to the files expected, so it was not used.")
            state, reason = self._check(side, pack, files)
            step(99)
            if state != "ready":
                raise InstallFailure(reason)
            self._children.stop(side)
            with self._checking[side], self._children.turn(side):
                step(99)  # the last moment a cancel can keep it from appearing
                target = self.folder(side)
                if target.exists():
                    self._put_away(target)
                _rename(files, target)
                self._seen.pop(side, None)
        finally:
            delete_folder(work)

    def _download(self, what: Download, path: Path, keep_on: Callable[[int], None]) -> None:
        digest, size = hashlib.sha256(), 0
        with self._fetch(what.url) as reply, path.open("xb") as f:
            while chunk := reply.read(CHUNK):
                size += len(chunk)
                if size > what.size:
                    break
                digest.update(chunk)
                f.write(chunk)
                keep_on(len(chunk))
        if size < what.size:
            raise InstallFailure("The download was cut short. Check the connection and try again.")
        if size > what.size or digest.hexdigest() != what.sha256:
            raise InstallFailure(
                "The file at the download's address is not the one Athena expects, so it was not used. "
                "A newer Athena may know the new one."
            )

    def _put_away(self, folder: Path) -> None:
        """Takes `folder` out of its place in one step, then deletes it."""
        aside = folder.with_name(f"old-{folder.name}-{os.urandom(4).hex()}")
        _rename(folder, aside)
        delete_folder(aside)


def _not_here(side: VoicePart) -> str:
    return NOT_HERE.format(name=NAMES.get(side, "This"))


def _rename(source: Path, target: Path) -> None:
    """A scanner may hold a file just written for a moment: tried for about three seconds."""
    for wait in (0.1, 0.3, 0.6, 1.0, 1.0):
        try:
            os.replace(source, target)
            return
        except PermissionError:
            time.sleep(wait)
    os.replace(source, target)

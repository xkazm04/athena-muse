"""A project's packages, installed once and copied from then on.

Every try and every look stands in a copy of its own, set up on the person's own commit. For a project of a
thousand packages that takes a minute alone and five when several do it at once, and it comes to the same
each time. So the first one keeps what its setup left, before anyone has worked in its copy, and the others
get a copy of that. A few copies are made ahead, while nobody waits for one: each is moved into place, once,
and that takes no time. No agent's process can reach the folder (`runs/box.py`), so none can leave anything
in it for the next. What nobody asked for in a while is deleted; a start of the app deletes all of it."""

from __future__ import annotations

import logging
import os
import secrets
import shutil
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from pathlib import Path

from athena.runs import box

log = logging.getLogger(__name__)

#: How long it stays after the last one asked.
KEEP_S = 20 * 60.0
#: Below this many threads a copy waits for the disk, above it the disk for itself.
_THREADS = 16
_ASK_S = 0.25
#: So many copies stand ready, made with so many threads, and none where the disk has less room than this.
SPARES, _BEHIND, ROOM = 3, 8, 40 * 1024**3


@dataclass
class _Kept:
    turn: threading.Lock = field(default_factory=threading.Lock)  # who installs, while the others wait
    paths: list[str] | None = None  # what the setup left, from the copy's root; None: not made yet
    users: int = 0
    asked: float = 0.0
    copying: int = 0  # who waits for a copy right now
    spares: list[Path] = field(default_factory=list)
    filling: bool = False


class Ready:
    """What setups left, each under the name of the commit and the commands it came from."""

    def __init__(self, data: Path) -> None:
        self._data = data
        self._at = data / box.FOLDER / box.READY
        self._lock = threading.Lock()
        self._kept: dict[str, _Kept] = {}
        self._over = threading.Event()

    def close(self) -> None:
        """No more copies are made ahead."""
        self._over.set()

    def stand(
        self,
        name: str,
        root: Path,
        install: Callable[[], None],
        left: Callable[[], Sequence[str]],
        stop: threading.Event,
    ) -> None:
        """Sets `root` up: by `install`, whose outcome (`left`) is kept for the others, or by a copy of it."""
        with self._lock:
            one = self._kept.setdefault(name, _Kept())
            one.users += 1
        try:
            if one.paths is None and not self._first(name, one, root, install, left, stop):
                return
            came = self._spare(one, root) or self._copied(name, one, root, stop)
            if not came and not stop.is_set():
                log.warning("the packages kept could not be copied; they are installed")
                install()
        finally:
            with self._lock:
                one.users -= 1
                one.asked = time.monotonic()
            self._fill(name, one)
            later = threading.Timer(KEEP_S + 1, self._tidy)
            later.daemon = True
            later.start()

    def _first(
        self,
        name: str,
        one: _Kept,
        root: Path,
        install: Callable[[], None],
        left: Callable[[], Sequence[str]],
        stop: threading.Event,
    ) -> bool:
        """Waits for the one who installs, or is it. True when there is something to copy."""
        while not one.turn.acquire(timeout=_ASK_S):
            if stop.is_set():
                return False
        try:
            if one.paths is not None:
                return True
            install()
            paths = [] if stop.is_set() else list(left())
            if paths and all(_copy(root / path, self._at / name / path, stop) for path in paths):
                one.paths = paths
            else:
                box.put_away(self._at / name, self._data)
            return False
        finally:
            one.turn.release()

    def _copied(self, name: str, one: _Kept, root: Path, stop: threading.Event) -> bool:
        with self._lock:
            one.copying += 1
        try:
            return all(_copy(self._at / name / path, root / path, stop) for path in one.paths or ())
        finally:
            with self._lock:
                one.copying -= 1

    def _spare(self, one: _Kept, root: Path) -> bool:
        """Moves a copy made ahead into `root`. False when there is none, or not all of it could be moved."""
        with self._lock:
            if not one.spares:
                return False
            spare = one.spares.pop(0)
        try:
            for path in one.paths or ():
                (root / path).parent.mkdir(parents=True, exist_ok=True)
                os.replace(spare / path, root / path)
            return True
        except OSError:
            return False
        finally:
            box.put_away(spare, self._data)

    def _fill(self, name: str, one: _Kept) -> None:
        with self._lock:
            if one.filling or not one.paths:
                return
            one.filling = True
        threading.Thread(target=self._make_ahead, args=(name, one), name="swarm-spares", daemon=True).start()

    def _make_ahead(self, name: str, one: _Kept) -> None:
        """Copies until enough stand ready, one after another, and none while somebody waits for theirs."""
        while True:
            with self._lock:
                known = self._kept.get(name) is one and not self._over.is_set()
                if not known or len(one.spares) >= SPARES or shutil.disk_usage(self._at).free < ROOM:
                    one.filling = False
                    return
                waits = one.copying > 0
            if waits:
                self._over.wait(_ASK_S)
                continue
            spare = self._at / f"{name}.{secrets.token_hex(4)}"
            whole = all(
                _copy(self._at / name / path, spare / path, self._over, _BEHIND) for path in one.paths or ()
            )
            with self._lock:
                if whole and self._kept.get(name) is one:
                    one.spares.append(spare)
                    continue
                one.filling = False
            box.put_away(spare, self._data)
            return

    def _tidy(self) -> None:
        with self._lock:
            now = time.monotonic()
            for name in [n for n, k in self._kept.items() if not k.users and now - k.asked >= KEEP_S]:
                for folder in (self._at / name, *self._kept.pop(name).spares):
                    box.put_away(folder, self._data)


def _copy(source: Path, target: Path, stop: threading.Event, threads: int = _THREADS) -> bool:
    """A file or a folder with all in it, with many threads and behind the person's own work."""
    if stop.is_set():
        return False
    if not source.is_dir():
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
        except OSError:
            return False
        return True
    if sys.platform != "win32":
        shutil.copytree(source, target, symlinks=True, dirs_exist_ok=True)
        return True
    quiet = ["/NFL", "/NDL", "/NJH", "/NJS", "/NP", "/R:1", "/W:1"]
    program = subprocess.Popen(
        ["robocopy", str(source), str(target), "/E", "/SJ", "/SL", f"/MT:{threads}", *quiet],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        stdin=subprocess.DEVNULL,
        creationflags=subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS,
    )
    while program.poll() is None:
        if stop.wait(_ASK_S / 2):
            program.kill()
            program.wait()
            return False
    return program.returncode < 8  # below it says how much was copied, from it on what was not

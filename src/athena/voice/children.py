"""The model programs on this computer: one at a time per side, each ended with its process tree.

They get the few variables Windows needs and nothing else from the daemon's environment (no key, no
token), and what they print is never logged: it may hold the person's words.
"""

from __future__ import annotations

import contextlib
import logging
import os
import shutil
import subprocess
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import cast

from athena.apps.client import end_tree
from athena.engine import cli
from athena.voice.manifest import VoicePart

log = logging.getLogger(__name__)

_KEPT = ("SYSTEMROOT", "WINDIR", "SYSTEMDRIVE", "PATH", "TEMP", "TMP", "NUMBER_OF_PROCESSORS")


class ChildFailure(Exception):
    """The program could not be started, took too long or was stopped. Its text is plain words."""


@dataclass(frozen=True)
class Done:
    code: int
    out: bytes


def bare_env() -> dict[str, str]:
    return {k: v for k, v in os.environ.items() if k.upper() in _KEPT}


def threads() -> int:
    """How many processor threads a model may use: half of them, from 2 to 8, so the app stays quick."""
    return max(2, min(8, (os.cpu_count() or 4) // 2))


class Tree:
    """A running program and everything it starts, ended in one step: the engines' Windows job (ADR 0067),
    which no child slips out of as `taskkill` lets one."""

    def __init__(self, proc: subprocess.Popen[bytes]) -> None:
        self._proc = proc
        self._job = cli._Job(cast("subprocess.Popen[str]", proc))
        self._lock = threading.Lock()

    def kill(self) -> None:
        """The processes only: the pipes are closed by the thread that reads them."""
        with self._lock:
            cli.kill_tree(cast("subprocess.Popen[str]", self._proc), self._job)

    def end(self) -> None:
        """The processes and the pipes. May be called again."""
        with self._lock:
            if self._job.end():
                with contextlib.suppress(subprocess.TimeoutExpired):
                    self._proc.wait(timeout=10)
            end_tree(self._proc)
            self._job.close()


class Children:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._turn: dict[VoicePart, threading.Lock] = {
            "hear": threading.Lock(),
            "speak": threading.Lock(),
            "ears": threading.Lock(),
            "voice": threading.Lock(),
        }
        self._running: dict[VoicePart, Tree] = {}
        self._stopped: set[Tree] = set()

    def turn(self, side: VoicePart) -> threading.Lock:
        """Held while a side's program runs, and while a part's files are replaced or removed."""
        return self._turn[side]

    def run(self, side: VoicePart, argv: list[str], cwd: Path, timeout_s: float) -> Done:
        """Runs one program to its end. The caller holds the side's `turn`."""
        flags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
        try:
            proc = subprocess.Popen(
                argv,
                cwd=cwd,
                env=bare_env(),
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                creationflags=flags,
                start_new_session=sys.platform != "win32",
            )
        except (OSError, ValueError) as e:
            raise ChildFailure("it could not be started") from e
        tree = Tree(proc)
        with self._lock:
            self._running[side] = tree
        try:
            out, _ = proc.communicate(timeout=timeout_s)
        except subprocess.TimeoutExpired:
            raise ChildFailure("it took too long and was stopped") from None
        finally:
            with self._lock:
                self._running.pop(side, None)
                stopped = tree in self._stopped
                self._stopped.discard(tree)
            tree.end()
        if stopped:
            raise ChildFailure("it was stopped")
        return Done(proc.returncode, out)

    def stop(self, side: VoicePart | None = None) -> None:
        """Ends what is running now, for one side or for both."""
        with self._lock:
            ending = [t for s, t in self._running.items() if side in (None, s)]
            self._stopped.update(ending)
        for tree in ending:
            tree.kill()


def delete_folder(folder: Path) -> None:
    """Deletes a folder; what is held for a moment is tried again, and `sweep` has the last word."""
    for wait in (0.0, 0.1, 0.3, 0.6, 1.0):
        time.sleep(wait)
        with contextlib.suppress(FileNotFoundError):
            shutil.rmtree(folder, ignore_errors=True)
        if not folder.exists():
            return
    log.warning("a temporary voice folder could not be deleted yet; it is deleted when Athena next starts")

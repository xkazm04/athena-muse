"""What no test has to wait for (conftest.py applies it, before any product module loads).

Each of these is time the product spends on purpose, or a tool's own habit, that says nothing about the
code under test. The code still runs as it is: nothing here skips a step or fakes an answer.

- **The disk.** SQLite waits until each commit is on the platter, so that a power cut loses nothing. A test
  stops the daemon by an error or by ending its process, which a commit survives either way: what is handed to
  the operating system stays. Opening a daemon on a fresh folder took 240 to 460 ms with the wait, 48 without.
- **A test's own web server.** `serve_forever` looks every half second whether it should stop, and
  `shutdown` waits for that look.
- **Git on Windows.** `Git\\cmd\\git.exe`, the one an installed Git puts on the path, only starts the real
  one: two programs for each command (46 ms against 29). The real one is put on the path just before it.
- **A console for each program.** The daemon has no window, so on Windows it starts git with a hidden console,
  and Windows starts a `conhost.exe` for that beside it. The tests have a console, which their programs can
  share: 111 git commands a second instead of 80, eight at a time. Starting programs is nearly all the time
  of a run's tests, and the computer starts only so many a second whatever the number of shards.
- **Git's housekeeping.** Each commit and merge starts `git maintenance` to see whether there is any to do
  (76 ms a commit against 41). A test's git reads a settings file of its own, which has it off, and none of
  the person's: a signing key or a default branch has no part in a test.

Measured 27 Dec 2026 on Windows 11, ARM, with other programs open.
"""

from __future__ import annotations

import ctypes
import os
import shutil
import socketserver
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

#: This Python itself, for a program a test starts that needs nothing installed: on Windows the one in a
#: virtual environment is a launcher, a second program for each start (60 ms against 45).
PYTHON: str = getattr(sys, "_base_executable", None) or sys.executable
#: All that git is told in a test, unless it says more in a file of its own.
GIT_SETTINGS = "[maintenance]\n\tauto = false\n[gc]\n\tauto = 0\n"
#: How often a test's web server looks whether it should stop, in seconds.
LOOK_S = 0.01

_connect = sqlite3.connect


def _connect_without_sync(database: Any, *args: Any, **kwargs: Any) -> sqlite3.Connection:
    db = _connect(database, *args, **kwargs)
    if not kwargs.get("uri"):  # those are opened only to read
        db.execute("PRAGMA synchronous = OFF")
    return db


def _real_git_first() -> None:
    found = shutil.which("git")
    if os.name != "nt" or found is None or Path(found).parent.name.lower() != "cmd":
        return
    said = subprocess.run([found, "--exec-path"], capture_output=True, text=True, check=False).stdout.strip()
    real = Path(said).parents[1] / "bin" if said else None  # <arch>/libexec/git-core
    if real is None or not (real / "git.exe").is_file():
        return
    folders = os.environ["PATH"].split(os.pathsep)
    wrapper = os.path.normcase(Path(found).parent)
    at = next((i for i, f in enumerate(folders) if os.path.normcase(f.rstrip("\\/")) == wrapper), 0)
    os.environ["PATH"] = os.pathsep.join([*folders[:at], str(real), *folders[at:]])


def _share_the_console() -> None:
    if sys.platform == "win32" and ctypes.windll.kernel32.GetConsoleCP():  # else each would open a window
        subprocess.CREATE_NO_WINDOW = 0  # type: ignore[misc]


def _own_git_settings() -> None:
    """Git as a test finds it: no settings of the person's or of the computer's, and no housekeeping."""
    file = Path(tempfile.gettempdir()) / "athena-tests.gitconfig"
    if not file.is_file() or file.read_text(encoding="utf-8") != GIT_SETTINGS:
        file.write_text(GIT_SETTINGS, encoding="utf-8")
    os.environ["GIT_CONFIG_GLOBAL"] = str(file)
    os.environ["GIT_CONFIG_NOSYSTEM"] = "1"


def install() -> None:
    """For the rest of the process, and for git in the programs it starts. Idempotent."""
    if sqlite3.connect is _connect_without_sync:
        return
    sqlite3.connect = _connect_without_sync  # type: ignore[assignment]
    socketserver.BaseServer.serve_forever.__defaults__ = (LOOK_S,)
    _real_git_first()
    _own_git_settings()
    _share_the_console()

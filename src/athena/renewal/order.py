"""What the helper is told, and the few files beside it (`<data>/renewal`, named in `scripts/renew.mjs`)."""

from __future__ import annotations

import ctypes
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Literal

from athena import clock

FOLDER = "renewal"
HELPER = "renew.mjs"
#: A helper that has not touched its lock for this long is gone (`STALE` in the script).
STALE_S = 60.0
#: How long a helper may take to say that it is there.
THERE_S = 20.0

Way = Literal["light", "whole"]

#: Starts the helper and ends at once, so that nothing links it to the service: the shell ends the service
#: with every program below it. Without a window; what the helper starts shares its console.
_LAUNCH = (
    "import subprocess, sys\n"
    "win = sys.platform == 'win32'\n"
    "flags = subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP if win else 0\n"
    "no = subprocess.DEVNULL\n"
    "subprocess.Popen(sys.argv[1:], stdin=no, stdout=no, stderr=no, creationflags=flags, "
    "start_new_session=not win)\n"
)


def lives(pid: int) -> bool:
    if sys.platform != "win32":
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return False
        except PermissionError:
            return True
        return True
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.OpenProcess.restype = ctypes.c_void_p
    handle = kernel32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not handle:
        return bool(ctypes.get_last_error() == 5)  # there, and another account's
    code = ctypes.c_uint32()
    asked = kernel32.GetExitCodeProcess(ctypes.c_void_p(handle), ctypes.byref(code))
    kernel32.CloseHandle(ctypes.c_void_p(handle))
    return bool(asked) and code.value == 259  # STILL_ACTIVE


def _write(path: Path, data: Any) -> None:
    part = path.with_name(f"{path.name}.{os.getpid()}.part")
    part.write_text(json.dumps(data), encoding="utf-8")
    for n in range(40):
        try:
            os.replace(part, path)
            return
        except PermissionError:  # on Windows a reader can hold the name for a moment
            if n == 39:
                raise
            time.sleep(0.05)


def _read(path: Path) -> dict[str, Any] | None:
    try:
        found = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return found if isinstance(found, dict) else None


class Desk:
    """The folder both sides write in."""

    def __init__(self, data: Path) -> None:
        self.data = data
        self.at = data / FOLDER

    def file(self, name: str) -> Path:
        return self.at / name

    def read(self) -> dict[str, Any] | None:
        """The order there is, ended or not."""
        found = _read(self.file("order.json"))
        return found if found and {"id", "from", "to", "step"} <= found.keys() else None

    def drop(self) -> None:
        """Nothing is ordered any more, and the shell is asked for nothing."""
        for name in ("order.json", "hold"):
            self.file(name).unlink(missing_ok=True)

    def running(self, shell: int) -> None:
        """Which processes run this data, for the helper that ends them."""
        self.at.mkdir(parents=True, exist_ok=True)
        _write(self.file("running.json"), {"shell": shell, "daemon": os.getpid(), "at": time.time() * 1000})

    def write(self, repo: Path, before: str, to: str, way: Way) -> None:
        self.at.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(repo / "scripts" / HELPER, self.file(HELPER))
        order = {"v": 1, "id": clock.mint("renew_"), "repo": str(repo), "data": str(self.data)}
        _write(
            self.file("order.json"),
            {**order, "from": before, "to": to, "way": way, "step": "ending", "at": clock.now_iso()},
        )

    def hold(self) -> None:
        """The shell starts no service until the helper lets it."""
        self.file("hold").write_text("wait", encoding="utf-8")

    def working(self) -> bool:
        """Whether a helper is at it."""
        lock = _read(self.file("lock"))
        try:
            age = time.time() - self.file("lock").stat().st_mtime
        except OSError:
            return False
        return lock is not None and age < STALE_S and lives(int(lock.get("pid", 0)))

    def launch(self, node: str) -> bool:
        """Starts the helper; whether it is at work."""
        python = getattr(sys, "_base_executable", None) or sys.executable
        try:
            subprocess.run(
                [python, "-I", "-c", _LAUNCH, node, str(self.file(HELPER)), str(self.at)],
                cwd=self.at,
                check=False,
                timeout=THERE_S,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
            )
        except (OSError, subprocess.SubprocessError):
            return False
        until = time.monotonic() + THERE_S
        while time.monotonic() < until:
            if self.working():
                return True
            order = self.read()
            if order is None or order.get("ended"):  # so quick that it is gone again
                return True
            time.sleep(0.1)
        return False

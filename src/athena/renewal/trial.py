"""A newer version tried apart from the one that runs: its packages installed, its window and its app built,
and its service opened on a copy of the data.

Its code runs here for the first time, so it is given less than the switch would give it: no key, no peer, no
engine, and a service that only opens and answers (`--try`)."""

from __future__ import annotations

import json
import os
import re
import shutil
import sqlite3
import sys
import threading
import time
import urllib.request
from collections.abc import Mapping
from contextlib import closing
from pathlib import Path
from typing import Any

from athena import clock
from athena.codes import Said, said
from athena.copies import DATABASE
from athena.engine.cli import which
from athena.renewal.checkout import SHELL, SHORT, Checkout, CheckoutError
from athena.runs.git import delete_tree
from athena.runs.process import Program, watched

GB = 1024**3
#: Free space asked for: the copy with its packages, and the app's build on top while none was made yet.
ROOM_GB, ROOM_APP_GB = 3, 8
PACKAGES_S = 20 * 60.0
WINDOW_S = 15 * 60.0
APP_S = 60 * 60.0
#: How long the service may take to open the data and answer.
ANSWER_S = 4 * 60.0
#: What the shell and a window ask first.
ASKED = ("/health", "/standing", "/spaces")
_KEPT_BYTES = 8000

_SECRET = re.compile(r"KEY|TOKEN|SECRET|PASSW|CREDENTIAL", re.IGNORECASE)
_THEIRS = re.compile(
    r"ATHENA_|GIT_|CARGO(?!_HOME$)|TAURI_|VIRTUAL_ENV$|UV_RUN_|npm_|PNPM_SCRIPT|INIT_CWD|RUST_RECURSION"
    r"|VITE_|PYTHON",
    re.IGNORECASE,
)


class Later(Exception):
    """It could not be tried now, which says nothing of the version."""

    def __init__(self, why: Said) -> None:
        super().__init__(why.text)
        self.why = why


class Failed(Later):
    """The version did not pass."""


class Stopped(Exception):
    """The try was ended from outside."""


def bare_env(env: Mapping[str, str] = os.environ) -> dict[str, str]:
    """The computer's environment without a key, and without what Athena and her tools put in it."""
    out = {k: v for k, v in env.items() if not _SECRET.search(k) and not _THEIRS.match(k)}
    venv = env.get("VIRTUAL_ENV")
    if venv:
        inside = os.path.normcase(os.path.abspath(venv))
        for name in [k for k in out if k.upper() == "PATH"]:
            parts = out[name].split(os.pathsep)
            kept = [p for p in parts if not os.path.normcase(os.path.abspath(p)).startswith(inside)]
            out[name] = os.pathsep.join(kept)
    return out


class Trial:
    def __init__(self, checkout: Checkout, data: Path, folder: Path, stop: threading.Event) -> None:
        """`folder`: Athena's own for this (`<data>/renewal`)."""
        self._checkout = checkout
        self._data = data
        self._at = folder / "try"
        self._copy = folder / "try-data"
        self._target = folder / "target"  # kept from one try to the next: it is most of the time
        self._log = folder / "try.log"
        self._stop = stop

    def clear(self) -> None:
        """Nothing stays of a try but its log and what the app's build can use again."""
        delete_tree(self._copy)
        delete_tree(self._at)
        self._checkout.forget_tries()

    def run(self, commit: str) -> None:
        """Returns when `commit` stands. Raises `Later`, `Failed` or `Stopped`."""
        app = any(p.startswith(SHELL) for p in self._checkout.changes(commit))
        for name in ("node", "uv", "pnpm", *(["cargo"] if app else [])):
            if which(name) is None:
                raise Later(said("renewal.no_tools", name=name))
        need = ROOM_GB + (ROOM_APP_GB if app and not self._target.is_dir() else 0)
        need += (self._data / DATABASE).stat().st_size // GB
        if shutil.disk_usage(self._data).free < need * GB:
            raise Later(said("renewal.no_room", need=need))
        self._log.parent.mkdir(parents=True, exist_ok=True)
        self._log.write_text(f"{clock.now_iso()} {commit}\n", encoding="utf-8")
        try:
            self.clear()
            self._checkout.add_try(self._at, commit)
        except CheckoutError as e:
            self._note(str(e))
            raise Later(said("renewal.try_folder")) from None
        try:
            packages = self._do(["uv", "sync", "--frozen", "--no-dev"], PACKAGES_S)
            if not packages or not self._do(["pnpm", "install", "--frozen-lockfile"], PACKAGES_S, CI="true"):
                raise Later(said("renewal.no_packages"))
            built = self._do(["pnpm", "-C", "apps/desktop", "build"], WINDOW_S, CI="true")
            window = self._at / "apps" / "desktop" / "dist"
            if not built or not all((window / f).is_file() for f in ("index.html", "athena.html")):
                raise Failed(said("renewal.try_window"))
            if app:
                manifest = ["--manifest-path", f"{SHELL}Cargo.toml", "--target-dir", str(self._target)]
                if not self._do(["cargo", "build", "--locked", *manifest], APP_S):
                    raise Failed(said("renewal.try_app"))
            self._opens(commit)
        finally:
            self.clear()

    def _note(self, text: str) -> None:
        with self._log.open("a", encoding="utf-8") as f:
            f.write(text.rstrip() + "\n")

    def _do(self, argv: list[str], limit: float, **more: str) -> bool:
        """One command in the copy, behind what the person does; whether it passed."""
        if self._stop.is_set():
            raise Stopped
        found = which(argv[0])
        command = [found or argv[0], *argv[1:]]
        try:
            program = Program(
                command, cwd=self._at, env={**bare_env(), **more}, keep=_KEPT_BYTES, background=True
            )
        except OSError as e:
            self._note(f"{argv}: {e}")
            return False
        with watched(program, self._stop, clock.awake_s() + limit) as watch:
            code = program.wait()
        if watch.why == "stopped":
            raise Stopped
        self._note(f"{' '.join(argv)}: {watch.why or code}")
        if code != 0:
            self._note(program.printed().decode("utf-8", "replace"))
        return code == 0 and watch.why is None

    def _opens(self, commit: str) -> None:
        """The new service on a copy of the data, which holds every word the data does: made last, gone
        first."""
        self._copy.mkdir(parents=True)
        with (
            closing(
                sqlite3.connect(f"{(self._data / DATABASE).resolve().as_uri()}?mode=ro", uri=True)
            ) as live,
            closing(sqlite3.connect(self._copy / DATABASE)) as copy,
        ):
            live.backup(copy)
        python = self._at / ".venv" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
        errors = self._at.with_name("try.err")
        env = {**bare_env(), "ATHENA_TWIN_POLL": "0"}
        argv = [str(python), "-m", "athena.server", "--data", str(self._copy), "--no-peer", "--try"]
        try:
            program = Program(argv, cwd=self._copy, env=env, errors=errors, output=False)
        except OSError as e:
            self._note(str(e))
            raise Failed(said("renewal.try_answer")) from None
        try:
            until = clock.awake_s() + ANSWER_S
            while clock.awake_s() < until and not program.ended():
                if self._stop.is_set():
                    raise Stopped
                if self._answers(commit):
                    return
                time.sleep(0.25)
        finally:
            program.close()
            words = errors.read_text(encoding="utf-8", errors="replace")[-_KEPT_BYTES:]
            self._note(words)
            errors.unlink(missing_ok=True)
        raise Failed(said("renewal.try_data" if "athena-refused:" in words else "renewal.try_answer"))

    def _answers(self, commit: str) -> bool:
        try:
            at = json.loads((self._copy / "daemon.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return False

        def ask(path: str) -> Any:
            asked = urllib.request.Request(
                f"http://127.0.0.1:{at['port']}{path}", headers={"Authorization": f"Bearer {at['token']}"}
            )
            with _DIRECT.open(asked, timeout=20) as answer:
                return json.load(answer)

        try:
            for path in ASKED:
                ask(path)
            return bool(ask("/renewal")["version"] == commit[:SHORT])
        except (OSError, ValueError, KeyError):
            return False


#: Loopback is asked directly, whatever proxy the computer names.
_DIRECT = urllib.request.build_opener(urllib.request.ProxyHandler({}))

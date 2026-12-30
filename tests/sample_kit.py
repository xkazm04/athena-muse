"""The sample world (scripts/sample_world.py) as `pnpm app:sample` runs it: the script as a process of its own
on a folder of the test's, in a shell full of keys that must not reach it, asked over HTTP."""

from __future__ import annotations

import contextlib
import json
import os
import socket
import subprocess
import sys
import urllib.error
import urllib.request
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from typing import Any

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
SCRIPT = SCRIPTS / "sample_world.py"

#: A developer's shell: none of these may reach the sample.
POISON = {
    "META_API_KEY": "poison-meta",
    "ANTHROPIC_API_KEY": "poison-anthropic",
    "OPENAI_API_KEY": "poison-openai",
    "ATHENA_ENGINE": "poison-engine",
    "ATHENA_DATA_DIR": "poison-folder",
    "GH_TOKEN": "poison-github",
    "SOME_SERVICE_SECRET": "poison-service",
    "HTTPS_PROXY": "http://poison.example:1",
}


def shell() -> dict[str, str]:
    return {**os.environ, **POISON, "PYTHONIOENCODING": "utf-8"}


def made(folder: Path, *more: str) -> subprocess.CompletedProcess[str]:
    """The script on `folder` to its end: it fills the folder, or says why it will not."""
    args = [sys.executable, str(SCRIPT), str(folder), *more]
    return subprocess.run(args, capture_output=True, encoding="utf-8", env=shell(), timeout=120)


class World:
    """A sample that is open: `get` and `post` are what its window asks."""

    def __init__(self, folder: Path, *more: str) -> None:
        self.folder = folder
        with socket.socket() as free:
            free.bind(("127.0.0.1", 0))
            port = free.getsockname()[1]
        args = [sys.executable, str(SCRIPT), str(folder), "--serve", str(port), *more]
        self.process = subprocess.Popen(
            args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding="utf-8", env=shell()
        )
        assert self.process.stdout is not None and self.process.stderr is not None
        for line in self.process.stdout:
            if "listening on" in line:
                break
        else:
            raise AssertionError(self.process.stderr.read())
        said = json.loads((folder / "daemon.json").read_text(encoding="utf-8"))
        self.url, self.token = f"http://127.0.0.1:{said['port']}", said["token"]
        self.made: dict[str, Any] = json.loads((folder / "sample.json").read_text(encoding="utf-8"))
        self.spaces: dict[str, str] = self.made["spaces"]

    def space(self, begins: str) -> str:
        """The id of the project whose name begins so."""
        return next(space for name, space in self.spaces.items() if name.startswith(begins))

    def ask(self, method: str, path: str, body: Any = None) -> tuple[int, Any]:
        head = {"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"}
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(self.url + path, data=data, headers=head, method=method)
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            with opener.open(request, timeout=30) as answer:
                return answer.status, json.loads(answer.read())
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()

    def get(self, path: str) -> Any:
        status, found = self.ask("GET", path)
        assert status == 200, (path, status, found)
        return found

    def post(self, path: str, body: Any = None) -> Any:
        status, found = self.ask("POST", path, body if body is not None else {})
        assert status in (200, 201), (path, status, found)
        return found

    def close(self) -> None:
        self.process.kill()
        self.process.communicate(timeout=30)


@contextlib.contextmanager
def opened(folder: Path, now: datetime | None = None) -> Iterator[World]:
    world = World(folder, *(["--now", now.isoformat()] if now is not None else []))
    try:
        yield world
    finally:
        world.close()

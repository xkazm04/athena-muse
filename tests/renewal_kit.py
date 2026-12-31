"""Athena on data of her own, started as if from a small folder that has somewhere to come from: what is newer
there is a commit away, and nothing is built, ended or started."""

from __future__ import annotations

import contextlib
import subprocess
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.contracts import RenewalView
from athena.errors import ApiError
from athena.renewal import at_sign_in, part
from athena.renewal import order as orders
from athena.server import create_app
from athena.standing import backstop
from standing_kit import Tasks

TOKEN = "t"


def git(at: Path, *args: str) -> str:
    who = ["-c", "user.name=x", "-c", "user.email=x@example.invalid", "-c", "core.autocrlf=false"]
    done = subprocess.run(["git", *who, *args], cwd=at, capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


def put(at: Path, files: dict[str, str | None]) -> None:
    for name, text in files.items():
        path = at / name
        if text is None:
            path.unlink()
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8", newline="\n")


@dataclass
class Folder:
    """The folder she runs from (`here`), where new versions come from (`origin`), who makes them (`far`)."""

    here: Path
    origin: Path
    far: Path

    def version(self, title: str = "newer", **files: str | None) -> str:
        """A new version at the origin; files by name, `__` for a slash and `_x_` for a dot."""
        named = {k.replace("__", "/").replace("_x_", "."): v for k, v in files.items()}
        put(self.far, named or {"src/a.py": f"{title}\n"})
        git(self.far, "add", "-A")
        git(self.far, "commit", "-q", "--allow-empty", "-m", title)
        git(self.far, "push", "-q", "origin", "main")
        return git(self.far, "rev-parse", "HEAD")

    @property
    def head(self) -> str:
        return git(self.here, "rev-parse", "HEAD")


def make_folder(at: Path) -> Folder:
    origin, far, here = at / "origin.git", at / "far", at / "here"
    git(at, "init", "-q", "--bare", "-b", "main", str(origin))
    git(at, "clone", "-q", str(origin), str(far))
    git(far, "checkout", "-q", "-B", "main")
    folder = Folder(here, origin, far)
    script = {
        "scripts/renew.mjs": "",
        "src/a.py": "one\n",
        "src/b.py": "one\n",
        ".gitignore": "docs/local/\n",
    }
    put(far, dict(script))
    folder.version("first", **{"README_x_md": "Athena\n"})
    git(at, "clone", "-q", str(origin), str(here))
    return folder


@dataclass
class Outside:
    """What a renewal would build, start and end, as a test says it goes."""

    tried: list[str] = field(default_factory=list)
    fails: BaseException | None = None
    during: Any = None  # called while it is tried
    launched: int = 0
    there: bool = True  # whether the helper comes
    working: bool = False
    ended: int = 0
    minutes: float = 0.0  # the clock is so far ahead
    tasks: Tasks = field(default_factory=Tasks)  # Windows' entries, of which no test makes a real one


class FakeTrial:
    def __init__(self, outside: Outside) -> None:
        self.outside = outside

    def run(self, commit: str) -> None:
        self.outside.tried.append(commit)
        if self.outside.during is not None:
            self.outside.during()
        if self.outside.fails is not None:
            raise self.outside.fails


@dataclass
class Kit:
    data: Path
    folder: Folder
    outside: Outside
    daemon: Daemon

    @property
    def renewal(self) -> part.Renewal:
        return self.daemon.renewal

    @property
    def desk(self) -> orders.Desk:
        return orders.Desk(self.data.resolve())

    def client(self) -> TestClient:
        return TestClient(create_app(self.daemon, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})

    def view(self) -> RenewalView:
        return self.renewal.view()

    def state(self) -> str:
        """Its state, with the code of the reason when there is one."""
        view = self.view()
        code = view.get("reason_code")
        return view["state"] + (f" {code['code']}" if code else "")

    def look(self) -> str:
        """The person has her look now; where she cannot, the press is refused and she goes on as she is."""
        with contextlib.suppress(ApiError):
            self.renewal.look_now({"now": True})
        self.renewal.tick()
        return self.state()

    def ends(self, how: str, **more: Any) -> None:
        """The helper ends its work: the folder is where that says, and she starts again."""
        order = self.desk.read()
        assert order is not None
        at = order["to"] if how == "done" else order["from"]
        git(self.folder.here, "reset", "-q", "--keep", at)
        orders._write(self.desk.file("order.json"), {**order, **more, "ended": how})
        self.outside.working = False
        self.reopen()

    def reopen(self) -> Daemon:
        self.daemon.store.close()
        self.daemon = open_daemon(self.data, self.folder, self.outside)
        return self.daemon


def open_daemon(data: Path, folder: Folder, outside: Outside) -> Daemon:
    daemon = Daemon.open(data)
    settle(daemon, folder, outside)
    return daemon


def settle(daemon: Daemon, folder: Folder, outside: Outside) -> None:
    daemon.renewal.root = folder.here
    daemon.renewal._version = None
    daemon.renewal._trial = lambda: FakeTrial(outside)  # type: ignore[assignment, return-value]

    def end() -> None:
        outside.ended += 1

    daemon.renewal.end = end


@pytest.fixture
def outside(monkeypatch: pytest.MonkeyPatch) -> Outside:
    """The shell of a source copy started her, the clock can be moved on, and the helper is a stand-in."""
    held = Outside()
    monkeypatch.setenv(part.SHELL_ENV, "4242")
    monkeypatch.setenv(backstop.SHELL_ENV, "athena.exe")
    monkeypatch.setattr(backstop, "PLATFORM", "win32")
    monkeypatch.setattr(backstop, "RUNNER", held.tasks)
    monkeypatch.setattr(at_sign_in, "_python", lambda: Path(__file__))
    monkeypatch.delenv("ATHENA_PACKAGED", raising=False)
    now, awake = clock.now, clock.awake_s
    monkeypatch.setattr(clock, "now", lambda: now() + timedelta(minutes=held.minutes))
    monkeypatch.setattr(clock, "awake_s", lambda: awake() + held.minutes * 60)

    def launch(_: orders.Desk, node: str) -> bool:
        held.launched += 1
        held.working = held.there
        return held.there

    monkeypatch.setattr(orders.Desk, "launch", launch)
    monkeypatch.setattr(orders.Desk, "working", lambda _: held.working)
    return held


@pytest.fixture
def renews(tmp_path: Path, outside: Outside) -> Iterator[Kit]:
    folder = make_folder(tmp_path)
    data = tmp_path / "data"
    kit = Kit(data, folder, outside, open_daemon(data, folder, outside))
    try:
        yield kit
    finally:
        kit.daemon.runs.shutdown()
        kit.daemon.store.close()


def utc(text: str) -> datetime:
    found = clock.parse_iso(text)
    assert found is not None
    return found

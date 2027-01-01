"""A daemon on disk whose runs start a fake agent on a small repository of their own, over a roadmap held
here in the place of `athena.openwork.store`."""

from __future__ import annotations

import copy
import functools
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from collections.abc import Callable, Collection, Iterator
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

import pytest

import quick
from athena.app import Daemon
from athena.contracts import AgentRun, CodingAgent, Goal, GoalStatus, Roadmap
from athena.engine.cli import CliCall, CliResult
from athena.errors import ApiError
from athena.openwork import store as openwork
from athena.runs.agents import Agent, ClaudeCode, Codex
from athena.turn import execute
from athena.usage.readers import Programs

HERE = Path(__file__).parent
FAKE = HERE / "runs_fake.py"
CHECK = "python check.py"
_REAL = {
    name: getattr(openwork, name)
    for name in ("folder_of", "with_folder", "roadmap", "set_goal_status", "move_goal", "add_goals")
}
_CHECK_PY = (
    "from pathlib import Path\n"
    "assert len(Path('README.md').read_text().split()) > 2, 'README says too little'\n"
)


def git(folder: Path, *args: str) -> str:
    done = subprocess.run(["git", *args], cwd=folder, capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


def goal(ident: str, title: str, *, priority: str = "p1", status: GoalStatus = "queued") -> Goal:
    return {"id": ident, "priority": priority, "title": title, "done_when": "it says so", "status": status}


def road(**over: Any) -> Roadmap:
    base: Roadmap = {
        "priorities": [
            {"id": "p1", "title": "Readable", "why": "people start at the README"},
            {"id": "p2", "title": "Fast"},
        ],
        "goals": [goal("g1", "Describe the project")],
        "autonomy": "written",
        "containment": "none",
        "agents": ["claude_code"],
        "checks": [CHECK],
        "setup": [],
        "unsandboxed_agreed": True,
    }
    base.update(over)  # type: ignore[typeddict-item]
    return base


@dataclass
class Plans:
    """What the plan readers are told, and what was asked of the programs."""

    claude: float | None = 10.0
    codex: float | None = 10.0
    sign_in: str = "Logged in using ChatGPT"
    asked: list[list[str]] = field(default_factory=list)

    def run(self, call: CliCall) -> CliResult:
        self.asked.append(call.argv)
        if call.argv[-2:] == ["login", "status"]:
            return CliResult([self.sign_in], "", 0)
        if "app-server" in call.argv:
            if self.codex is None:
                return CliResult([], "", 1)
            answer = json.loads((HERE / "fixtures" / "usage_codex.json").read_text(encoding="utf-8"))
            answer["result"]["rateLimits"]["primary"]["usedPercent"] = self.codex
            return CliResult([json.dumps(answer)], "", 0)
        if self.claude is None:
            return CliResult([], "", 1)
        answer = json.loads((HERE / "fixtures" / "usage_claude.json").read_text(encoding="utf-8"))
        answer["result"] = (
            "You are currently using your subscription to power your Claude Code usage\n\n"
            f"Current week (all models): {self.claude:g}% used"
        )
        return CliResult([json.dumps(answer)], "", 0)


class FakeOpenwork:
    def __init__(self) -> None:
        self.folders: dict[str, Path] = {}
        self.roads: dict[str, Roadmap] = {}
        self.moves: list[tuple[str, GoalStatus]] = []

    def folder_of(self, daemon: Daemon, space_id: str) -> Path | None:
        return self.folders.get(space_id)

    def with_folder(self, daemon: Daemon) -> list[str]:
        rows = daemon.store.query(
            "SELECT id FROM spaces WHERE COALESCE(phase, '') != 'closed' ORDER BY updated DESC, rowid DESC"
        )
        return [r["id"] for r in rows if r["id"] in self.folders]

    def roadmap(self, daemon: Daemon, space_id: str) -> Roadmap:
        return copy.deepcopy(self.roads[space_id])

    def set_goal_status(
        self,
        daemon: Daemon,
        space_id: str,
        goal_id: str,
        status: GoalStatus,
        continues: str | None = None,
    ) -> None:
        found = [one for one in self.roads[space_id]["goals"] if one["id"] == goal_id]
        if not found:  # as the daemon refuses it
            raise ApiError("unknown_ref", "there is no such goal in this project")
        self.moves.append((goal_id, status))
        found[0]["status"] = status
        if status not in ("queued", "running"):
            found[0].pop("continues", None)
        elif continues is not None:
            found[0]["continues"] = continues

    def add_goals(
        self,
        daemon: Daemon,
        space_id: str,
        goals: list[Goal],
        off: Collection[str] = (),
        *,
        first: bool = False,
    ) -> None:
        stay = [one for one in self.roads[space_id]["goals"] if one["id"] not in off]
        self.roads[space_id]["goals"] = [*goals, *stay] if first else [*stay, *goals]

    def status(self, space_id: str, goal_id: str = "g1") -> str:
        return next(g["status"] for g in self.roads[space_id]["goals"] if g["id"] == goal_id)


@dataclass
class Fakes:
    """What the two fake agents do: the spec each is started with, and what they saw."""

    folder: Path
    specs: dict[str, dict[str, Any]] = field(default_factory=dict)
    missing: set[str] = field(default_factory=set)

    def __post_init__(self) -> None:
        for name, fixture in (("claude_code", "runs_claude.jsonl"), ("codex", "runs_codex.jsonl")):
            self.set(name, fixture=fixture, files={"README.md": "# Tiny\nA tiny project.\n"})

    def set(self, agent: str, **spec: Any) -> None:
        spec["record"] = str(self.folder / f"{agent}.seen")
        self.specs[agent] = spec
        (self.folder / f"{agent}.json").write_text(json.dumps(spec), encoding="utf-8")

    def seen(self, agent: str = "claude_code") -> list[dict[str, Any]]:
        record = self.folder / f"{agent}.seen"
        if not record.exists():
            return []
        return [json.loads(line) for line in record.read_text(encoding="utf-8").splitlines()]

    def agents(self) -> dict[CodingAgent, Agent]:
        fakes = self

        def command(name: str) -> list[str] | None:
            if name in fakes.missing:
                return None
            return [quick.PYTHON, str(FAKE), str(fakes.folder / f"{name}.json")]

        class Claude(ClaudeCode):
            def find(self) -> list[str] | None:
                return command("claude_code")

        class CodexFake(Codex):
            def find(self) -> list[str] | None:
                return command("codex")

        return {"claude_code": Claude(), "codex": CodexFake()}


@dataclass
class Kit:
    daemon: Daemon
    data: Path
    repo: Path
    space: str
    work: FakeOpenwork
    plans: Plans
    fakes: Fakes

    @property
    def road(self) -> Roadmap:
        return self.work.roads[self.space]

    def project(self, name: str = "Another", **over: Any) -> str:
        space = open_ended(self.daemon, name)
        self.work.folders[space] = self.repo
        self.work.roads[space] = road(**over)
        return space

    def run(self, goal_id: str | None = None, **more: Any) -> AgentRun:
        """One run to its end."""
        started = self.daemon.runs.begin(self.space, goal_id, **more)
        return self.ended(started["id"])

    def ended(self, run_id: str) -> AgentRun:
        self.daemon.runs.wait(run_id, 60)
        return next(r for r in self.daemon.runs.view(self.space)["runs"] if r["id"] == run_id)

    def reopen(self) -> Daemon:
        self.daemon.store.close()
        self.daemon = open_daemon(self.data, self.plans, self.fakes)
        return self.daemon


def open_ended(daemon: Daemon, name: str) -> str:
    """A new project whose life is open: only such a one has a roadmap to work on."""
    space = daemon.spaces.create({"name": name})["id"]
    daemon.store.run("UPDATE spaces SET life = 'open' WHERE id = ?", (space,))
    return space


def open_daemon(data: Path, plans: Plans, fakes: Fakes) -> Daemon:
    daemon = Daemon.open(data)
    daemon.gate.set_executor(lambda card: execute(daemon, card))
    daemon.usage.accounts.programs = Programs(run=plans.run)
    daemon.runs.agents = fakes.agents()
    return daemon


@functools.cache
def _first_repo() -> tempfile.TemporaryDirectory[str]:
    """The repository every other one here is a copy of, built once a process (six git commands) and
    deleted with it. Only `make_repo` knows where it is, so no test can change what the next one gets."""
    held = tempfile.TemporaryDirectory(prefix="athena-runs-kit-", ignore_cleanup_errors=True)
    _build_repo(Path(held.name) / "repo")
    return held


def make_repo(folder: Path) -> Path:
    """A small repository with one commit: files of its own, no link to the one it is copied from."""
    shutil.copytree(Path(_first_repo().name) / "repo", folder)
    return folder


def _build_repo(folder: Path) -> None:
    folder.mkdir(parents=True)
    git(folder, "init", "-q", "-b", "main")
    git(folder, "config", "user.name", "Tiny Person")
    git(folder, "config", "user.email", "tiny@example.invalid")
    git(folder, "config", "core.autocrlf", "false")
    (folder / "README.md").write_text("# Tiny\n", encoding="utf-8", newline="\n")
    (folder / "check.py").write_text(_CHECK_PY, encoding="utf-8", newline="\n")
    git(folder, "add", "-A")
    git(folder, "commit", "-q", "-m", "first")


def real_roadmap(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    """Gives the kit's project the daemon's own roadmap, with what the fake held: for a test of what the
    roadmap itself refuses."""
    for name, function in _REAL.items():
        monkeypatch.setattr(openwork, name, function)
    openwork.point_at(kit.daemon, kit.space, kit.repo)
    openwork.agree(kit.daemon, kit.space, dict(kit.road))


@pytest.fixture
def kit(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Kit]:
    # `python check.py` is one of the checks: it is this Python's.
    path = os.path.dirname(quick.PYTHON) + os.pathsep + os.environ.get("PATH", "")
    monkeypatch.setenv("PATH", path)
    monkeypatch.delenv("VIRTUAL_ENV", raising=False)

    work = FakeOpenwork()
    monkeypatch.setattr(openwork, "folder_of", work.folder_of)
    monkeypatch.setattr(openwork, "with_folder", work.with_folder)
    monkeypatch.setattr(openwork, "roadmap", work.roadmap)
    monkeypatch.setattr(openwork, "set_goal_status", work.set_goal_status)
    monkeypatch.setattr(openwork, "move_goal", work.set_goal_status)
    monkeypatch.setattr(openwork, "add_goals", work.add_goals)
    (tmp_path / "fakes").mkdir()
    fakes = Fakes(tmp_path / "fakes")
    plans = Plans()
    repo = make_repo(tmp_path / "repo")
    daemon = open_daemon(tmp_path / "data", plans, fakes)
    space = open_ended(daemon, "Tiny")
    work.folders[space] = repo
    work.roads[space] = road()
    held = Kit(daemon, tmp_path / "data", repo, space, work, plans, fakes)
    try:
        yield held
    finally:
        held.daemon.runs.shutdown()
        held.daemon.store.close()


def alive(pid: int) -> bool:
    if sys.platform == "win32":
        out = subprocess.run(
            ["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True, check=False
        ).stdout
        return str(pid) in out
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


def until(done: Callable[[], object], seconds: float = 30.0) -> None:
    """Waits for something another thread or program does."""
    end = time.monotonic() + seconds
    while not done():
        assert time.monotonic() < end, "it never happened"
        time.sleep(0.05)


def branches(kit: Kit) -> list[str]:
    return git(kit.repo, "branch", "--format=%(refname:short)").splitlines()


def at(hour: int, day: int = 3) -> Any:

    return datetime(2030, 1, day, hour, 30).astimezone()  # local time, as the night host reads it


def night(kit: Kit, hour: int, day: int = 3) -> AgentRun | None:
    started = kit.daemon.runs.tick(at(hour, day))
    return None if started is None else kit.ended(started["id"])

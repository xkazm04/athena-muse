"""Projects whose finished work goes in by the person's standing word (ADR 0213): the runs' kit with agents
in a sandbox, a check that says a test ran and a reader who finds nothing; and, for work that is sent, a bare
repository in a temporary folder with a clone of it for each of two computers. Athena looks when a test says
so (`Side.look`), never by herself."""

from __future__ import annotations

import subprocess
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest

from athena import clock
from athena.app import Daemon
from athena.contracts import AgentRun, Card
from athena.runs import reading
from athena.runs.puts_in import PutsInHost
from athena.runs.store import Run, RunTable
from runs_kit import FakeOpenwork, Fakes, Kit, Plans, git, goal, open_daemon, open_ended, road
from runs_reader_kit import Reader

CHECK_PY = (
    "from pathlib import Path\n"
    "assert not (Path('a.txt').exists() and Path('rules-a-out.txt').exists()), 'both are here'\n"
    "print('Ran 1 test in 0.001s')\nprint()\nprint('OK')\n"
)


@dataclass
class Side:
    """One computer: its daemon, its folder and the project there."""

    kit: Kit
    hours: int = 0  # how much later it is by now, for her

    @property
    def daemon(self) -> Daemon:
        return self.kit.daemon

    @property
    def repo(self) -> Path:
        return self.kit.repo

    @property
    def space(self) -> str:
        return self.kit.space

    @property
    def putting(self) -> PutsInHost:
        return self.daemon.runs.putting

    def build(self, name: str, files: dict[str, str] | None = None, *, night: str | None = None) -> AgentRun:
        """A goal of that name, worked to its card."""
        ident = f"g-{name}"
        goals = self.kit.road["goals"]
        if all(one["id"] != ident for one in goals):
            goals.append(goal(ident, f"Make {name}"))
        self.kit.fakes.set(
            "codex", fixture="runs_codex.jsonl", files=files or {f"{name}.txt": f"{name}\n"}, runs=True
        )
        run = self.kit.run(ident, night=night)
        assert run["status"] == "review", run.get("reason")
        return run

    def give(self, *, push: bool = False) -> dict[str, Any]:
        """The person's yes, on what they read."""
        now = self.putting.view(self.space)
        assert "reason" not in now, now
        return dict(self.putting.give(self.space, now["branch"], push, now.get("remote")))

    def look(self) -> None:
        self.putting.look()

    def later(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """She looks when every pause is over."""
        self.hours += 2
        with monkeypatch.context() as then:
            now, passed = clock.now, timedelta(hours=self.hours)
            then.setattr(clock, "now", lambda: now() + passed)
            self.look()

    def run(self, run: AgentRun) -> AgentRun:
        return next(r for r in self.daemon.runs.view(self.space)["runs"] if r["id"] == run["id"])

    def row(self, run: AgentRun) -> Run:
        found = RunTable(self.daemon.store).get(run["id"])
        assert found is not None
        return found

    def alter(self, run: AgentRun, **body: Any) -> None:
        """Writes into a run what another part of Athena would have found."""
        row = self.row(run)
        row.body.update(body)
        RunTable(self.daemon.store).save(row)

    def card(self, run: AgentRun) -> Card:
        return self.daemon.gate.get(run["card"])

    def waits(self, run: AgentRun) -> str:
        """The code of why it waits; "" when it does not say."""
        now = self.run(run)
        assert now["status"] == "review", now["status"]
        return now["waits_code"]["code"] if "waits_code" in now else ""

    def commit(self, name: str, text: str = "mine\n") -> str:
        """The person's own version."""
        (self.repo / name).write_text(text, encoding="utf-8", newline="\n")
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", name)
        return self.tip()

    def tip(self) -> str:
        return git(self.repo, "rev-parse", "main")

    def files(self) -> set[str]:
        """What stands in the folder, and that nothing of it is half done."""
        assert git(self.repo, "status", "--porcelain") == ""
        return {p.name for p in self.repo.iterdir() if p.name != ".git"}

    def reopen(self) -> None:
        self.kit.reopen()


def side_of(tmp: Path, name: str, repo: Path, work: FakeOpenwork) -> Side:
    """Another computer, with a data folder of its own."""
    home = tmp / name
    (home / "fakes").mkdir(parents=True)
    fakes, plans = Fakes(home / "fakes"), Plans()
    daemon = open_daemon(home / "data", plans, fakes)
    space = open_ended(daemon, name)
    work.folders[space], work.roads[space] = repo, road()
    return Side(Kit(daemon, home / "data", repo, space, work, plans, fakes))


def ready(side: Side) -> Side:
    side.kit.road.update(
        {"containment": "sandbox", "unsandboxed_agreed": False, "agents": ["codex"], "goals": []}
    )
    return side


def tested(repo: Path) -> None:
    (repo / "check.py").write_text(CHECK_PY, encoding="utf-8", newline="\n")
    git(repo, "commit", "-q", "-am", "a check that says a test ran")


@pytest.fixture
def quiet(monkeypatch: pytest.MonkeyPatch) -> Reader:
    """She looks only when told to, and the reader of a run's work finds nothing."""
    monkeypatch.setattr(PutsInHost, "kick", lambda self: None)
    reader = Reader([("accept", "")])
    monkeypatch.setattr(reading, "engine_for", lambda daemon, space_id: reader)
    return reader


@pytest.fixture
def here(kit: Kit, quiet: Reader) -> Side:
    """One computer, and nothing is sent anywhere."""
    tested(kit.repo)
    return ready(Side(kit))


@dataclass
class Two:
    one: Side
    two: Side
    there: Path  # where both send

    def at(self) -> str:
        return git(self.there, "rev-parse", "main")

    def held(self) -> set[str]:
        return set(git(self.there, "ls-tree", "--name-only", "main").split())

    def away(self, gone: bool = True) -> None:
        """It cannot be reached, or can again."""
        aside = self.there.with_name("not-there.git")
        self.there.rename(aside) if gone else aside.rename(self.there)


def clone(there: Path, to: Path) -> Path:
    subprocess.run(["git", "clone", "-q", str(there), str(to)], check=True, capture_output=True)
    git(to, "config", "user.name", "Tiny Person")
    git(to, "config", "user.email", "tiny@example.invalid")
    git(to, "config", "core.autocrlf", "false")
    return to


@pytest.fixture
def two(kit: Kit, quiet: Reader, tmp_path: Path) -> Iterator[Two]:
    tested(kit.repo)
    there = tmp_path / "there.git"
    subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(there)], check=True)
    git(kit.repo, "remote", "add", "origin", str(there))
    git(kit.repo, "push", "-q", "-u", "origin", "main")
    far = ready(side_of(tmp_path, "far", clone(there, tmp_path / "far-repo"), kit.work))
    try:
        yield Two(ready(Side(kit)), far, there)
    finally:
        far.daemon.runs.shutdown()
        far.daemon.store.close()

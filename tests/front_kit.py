"""A small repository of data, a project standing on it, and finished pieces that wait, for the page such a
project has of its own (ADR 0240). Everything in it is invented."""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.buildup import adopt
from athena.frontpage import declared, reading, show, store
from athena.openwork import store as roadmaps
from athena.runs.store import Run, RunTable
from athena.server import create_app
from runs_kit import git

PAGE = """<!doctype html>
<html lang="en"><head><title>Loaves</title><style>body { margin: 0 }</style></head>
<body><main id="all"></main>
<script>
const data = JSON.parse(document.getElementById("data").textContent);
document.getElementById("all").textContent = data.project.name;
</script></body></html>
"""
FILES = {"files": [{"path": "known/measured.json"}, {"path": "cases/*.json"}]}


@dataclass
class Bakery:
    daemon: Daemon
    client: TestClient
    repo: Path
    space: str

    def write(self, path: str, what: Any) -> Path:
        at = self.repo / path
        at.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(what, bytes):
            at.write_bytes(what)
        else:
            at.write_text(what if isinstance(what, str) else json.dumps(what), encoding="utf-8", newline="\n")
        return at

    def commit(self, words: str = "more") -> str:
        git(self.repo, "add", "-A")
        git(self.repo, "commit", "-q", "-m", words)
        return git(self.repo, "rev-parse", "HEAD")

    def look(self, *paths: str, folder: tuple[str, ...] = ()) -> reading.Found:
        wanted: list[dict[str, str]] = [{"path": p} for p in paths]
        wanted += [{"path": p, "from": "folder"} for p in folder]
        return reading.look(self.daemon, self.space, declared.read({"files": wanted}))

    def left(self, *paths: str, folder: tuple[str, ...] = ()) -> dict[str, str]:
        """What is left out, each with the last word of its code."""
        found = self.look(*paths, folder=folder)
        return {one.path: one.why.code["code"].rsplit(".", 1)[1] for one in found.left}

    def waits(self, name: str, files: dict[str, str], *, status: str = "review", **over: Any) -> Run:
        """A piece of an agent's on a branch of its own. `over`: what of its row is another way."""
        base = git(self.repo, "rev-parse", "HEAD")
        branch, home = f"athena/{name}", git(self.repo, "branch", "--show-current")
        git(self.repo, "switch", "-q", "-c", branch)
        for path, text in files.items():
            self.write(path, text)
        head = self.commit(name)
        git(self.repo, "switch", "-q", home)
        body: dict[str, Any] = {
            "goal": f"goal_{name}", "title": f"Make {name}", "agent": "codex", "sandboxed": True,
            "branch": branch, "checks": [{"command": "npm test", "ok": True, "tests": True}],
        }  # fmt: skip
        place = {"repo": str(Path(git(self.repo, "rev-parse", "--show-toplevel"))), "base": base}
        place |= {"base_branch": home, "head": head}
        body |= {k: v for k, v in over.items() if k not in ("place", "started")}
        started = over.get("started", "2027-01-01T08:00:00Z")
        run = Run(
            f"agrun_{name}",
            self.space,
            status,  # type: ignore[arg-type]
            started,
            None,
            body,
            {**place, **over.get("place", {})},
        )
        RunTable(self.daemon.store).insert(run)
        return run

    def put(self, html: str = PAGE, files: Any = None, by: str = "Claude Code") -> int:
        return store.put(self.daemon, self.space, html, FILES if files is None else files, by=by)[0]["n"]

    def shown(self, **body: Any) -> tuple[str, Any]:
        """The document the shell is handed, and the data its page reads."""
        got = self.client.post(f"/spaces/{self.space}/front/show", json={"look": "dark", **body})
        assert got.status_code == 200, got.text
        page = self.client.get(f"/pages/show/{got.json()['ticket']}")
        assert page.status_code == 200
        return page.text, read(page.text)


def read(document: str) -> Any:
    """The data as the browser finds it: what stands in the first element of that name, up to what ends it."""
    found = re.search(r'<script type="application/json" id="data">(.*?)</script', document, re.DOTALL)
    assert found is not None
    return json.loads(found[1])


def project(daemon: Daemon, repo: Path, name: str = "Bakery") -> str:
    space = adopt.project(daemon, name, repo)
    roadmaps.point_at(daemon, space, repo)
    roadmaps.agree(daemon, space, {})
    return space


@pytest.fixture
def bakery(tmp_path: Path) -> Iterator[Bakery]:
    repo = tmp_path / "bakery"
    repo.mkdir()
    git(repo, "init", "-q", "-b", "main")
    for key, value in (("name", "t"), ("email", "t@example.invalid")):
        git(repo, "config", f"user.{key}", value)
    daemon = Daemon.open(tmp_path / "data")
    client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
    one = Bakery(daemon, client, repo.resolve(), "")
    one.write("known/measured.json", {"loaves": 41})
    one.write("cases/a.json", {"name": "Rye"})
    one.write("cases/b.json", {"name": "Spelt"})
    one.write("README.md", "# Bakery\n")
    one.commit("first")
    one.space = project(daemon, one.repo)
    yield one
    daemon.store.close()


__all__ = ["FILES", "PAGE", "Bakery", "bakery", "project", "read", "show"]

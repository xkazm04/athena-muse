"""A small repository taken up as open work, onboarded and signed."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import AdoptAnswer
from athena.openwork import facts
from athena.server import create_app
from shape_kit import conforms

SENTINEL = "PLANTED-value-nobody-may-read-7731"


README = """# Shop

A small web shop for one family business, run from their own computer.

- **Take an order**: a customer fills a basket and pays on delivery.
- **Print the packing slip**: one page per order.
- **Count the stock**: what is left on the shelf, after every order.

## Open

- Refunds are not handled yet.
"""


AGENTS = """# Rules

## What this is

The shop. Keep it small.

## Commands

```sh
npm test
npm run lint
```
"""


PACKAGE = {"name": "shop", "description": "The family shop", "scripts": {"test": "node test.js"}}


def _git(folder: Path, *args: str) -> str:
    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@example.invalid",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@example.invalid",
    }
    done = subprocess.run(["git", "-C", str(folder), *args], capture_output=True, env=env, check=True)
    return done.stdout.decode("utf-8")


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    if shutil.which("git") is None:
        pytest.skip("git is not installed")
    root = tmp_path / "shop"
    (root / "docs").mkdir(parents=True)
    (root / "README.md").write_text(README, encoding="utf-8")
    (root / "AGENTS.md").write_text(AGENTS, encoding="utf-8", newline="\r\n")  # as Windows writes it
    (root / "package.json").write_text(json.dumps(PACKAGE), encoding="utf-8")
    (root / ".gitignore").write_text(".env\nsecrets/\ncredentials.json\n", encoding="utf-8")
    _git(root, "init", "-q")
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "-m", "feat: take an order")
    (root / ".env").write_text(f"SHOP_PASSWORD={SENTINEL}\n", encoding="utf-8")
    (root / "credentials.json").write_text(json.dumps({"token": SENTINEL}), encoding="utf-8")
    (root / "secrets").mkdir()
    (root / "secrets" / "README.md").write_text(SENTINEL, encoding="utf-8")
    return root


@pytest.fixture(autouse=True)
def _agents(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(facts, "installed_agents", lambda: ["claude_code"])


@pytest.fixture
def home(tmp_path: Path) -> Iterator[tuple[Daemon, TestClient]]:
    daemon = Daemon.open(tmp_path / "data")
    client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
    yield daemon, client
    daemon.store.close()


def _say(client: TestClient, buildup_id: str, body: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    answered = client.post(f"/buildups/{buildup_id}/say", json=body or {})
    assert answered.status_code == 200, answered.text
    return [json.loads(line) for line in answered.text.splitlines() if line]


def _start(client: TestClient, root: Path) -> tuple[str, str, dict[str, Any]]:
    """Adopts `root` and has her read it: the project, the build-up's id and the build-up."""
    made = client.post("/adopt", json={"path": str(root)})
    assert made.status_code == 201, made.text
    conforms(made.json(), AdoptAnswer)
    buildup_id = made.json()["buildup_id"]
    events = _say(client, buildup_id)
    assert [e["type"] for e in events if e["type"] != "text"] == ["start", "buildup", "done"]
    return made.json()["space_id"], buildup_id, events[-2]["buildup"]


def _answer(client: TestClient, buildup_id: str, question: str, *values: str) -> dict[str, Any]:
    done = client.put(f"/buildups/{buildup_id}/answers/{question}", json={"values": list(values)})
    assert done.status_code == 200, done.text
    return done.json()


def _agree(client: TestClient, buildup_id: str) -> None:
    """The person turns unsandboxed runs on; the question is asked once the containment is none."""
    _answer(client, buildup_id, "containment", "none")
    _answer(client, buildup_id, "consent", "agree")


def _sign(client: TestClient, buildup_id: str) -> dict[str, Any]:
    rest = client.post(f"/buildups/{buildup_id}/decide-rest")
    assert rest.status_code == 200, rest.text
    signed = client.post(f"/buildups/{buildup_id}/sign", json={"rev": rest.json()["rev"]})
    assert signed.status_code == 200, signed.text
    return signed.json()

"""What the tests of the round after the list share (ADR 0189): a model that says what it is told to, a daemon
with its client, and folders that are looked at and signed."""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

import many_kit as kit
from athena.app import Daemon
from athena.contracts import Many
from athena.engine import TextDelta, Usage
from athena.many import round as rounds
from athena.server import create_app
from shape_kit import conforms

NOW = time.time()
ANSWER = json.dumps({"stands": "Two chapters stand, the third is begun.", "next": "Write the third chapter."})


class Reader:
    """A model that says what it is told to, and keeps what it was asked."""

    id = "claude_code"
    model = "a-model"
    simulated = False
    cost_estimated = True

    def __init__(self) -> None:
        self.asked: list[list[dict[str, Any]]] = []
        self.says: Any = ANSWER
        self.wait: threading.Event | None = None

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.asked.append(messages)
        if self.wait is not None:
            self.wait.wait(10)
        said = self.says(messages) if callable(self.says) else self.says
        if isinstance(said, Exception):
            raise said
        yield TextDelta(said)
        yield Usage(input_tokens=900, output_tokens=40)


@pytest.fixture
def reader(monkeypatch: pytest.MonkeyPatch) -> Reader:
    one = Reader()
    monkeypatch.setattr(rounds, "engine_for", lambda daemon, space_id: one)
    monkeypatch.setattr(rounds, "RUNNER", lambda work: work())
    return one


@pytest.fixture
def daemon(tmp_path: Path) -> Iterator[Daemon]:
    one = Daemon.open(tmp_path / "data")
    yield one
    one.store.close()


@pytest.fixture
def client(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})


def folder(root: Path, *commits: tuple[float, str], **files: str) -> Path:
    kit._repo(root, kit.Repo(files or {f"{root.name}.py": "x = 1\n"}, list(commits) or [(3, "start")]), NOW)
    return root


def looked(client: TestClient, folder: Path) -> dict[str, Any]:
    client.post("/many", json={"path": str(folder)})
    while (out := client.get("/many").json())["state"] == "looking":
        time.sleep(0.05)
    return out


def signed(client: TestClient, folder: Path) -> dict[str, Any]:
    looked(client, folder)
    done = client.post("/many/sign", json={})
    assert done.status_code == 200, done.text
    return client.get("/many").json()


def act(client: TestClient, act: str, **what: Any) -> dict[str, Any]:
    done = client.post("/many/round", json={"act": act, **what})
    assert done.status_code == 200, done.text
    conforms(done.json(), Many)
    return done.json()


def spaces(client: TestClient) -> dict[str, dict[str, Any]]:
    return {s["name"]: s for s in client.get("/spaces").json()["spaces"]}


def again(client: TestClient) -> None:
    client.app.state.many.fresh.now()  # type: ignore[attr-defined]

"""A project on two computers of one person, connected over real sockets on loopback, each with a clone of the
repository in a folder of its own."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.openwork import store as openwork
from athena.peer.client import call
from athena.server import create_app
from peer_kit import TOKEN, Two
from runs_kit import git

H = {"Authorization": f"Bearer {TOKEN}"}
ROAD: dict[str, Any] = {
    "checks": ["npm test"],
    "setup": ["npm ci"],
    "agents": ["codex"],
    "containment": "none",
    "unsandboxed_agreed": True,
}


class Pair(Two):
    """Desk and laptop, connected as a person's own computers are; both have the repository. No loop
    runs: a test says when one looks (`look_both`)."""

    def __init__(self, root: Path) -> None:
        super().__init__(root)
        self.root = root
        for daemon, other in ((self.desk, self.laptop), (self.laptop, self.desk)):
            name = "Laptop" if other is self.laptop else "Desk"
            self.peers(daemon).registry.admit(
                self.id(other),
                name=name,
                kind="pc",
                grants=["chat", "memory"],
                token=f"t-{name}",
                expires_days=None,
            )
        self.desk_repo, self.laptop_repo = root / "game", root / "elsewhere" / "game"
        self.desk_repo.mkdir()
        git(self.desk_repo, "init", "-q", "-b", "main")
        (self.desk_repo / "a.txt").write_text("a", encoding="utf-8")
        git(self.desk_repo, "add", "-A")
        git(self.desk_repo, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-qm", "first")
        self.laptop_repo.parent.mkdir()
        git(root, "clone", "-q", str(self.desk_repo), str(self.laptop_repo))
        self.d = TestClient(create_app(self.desk, TOKEN), headers=H)
        self.lap = TestClient(create_app(self.laptop, TOKEN), headers=H)
        self.space: str = self.desk.spaces.create({"name": "The game", "brief": "A small one"})["id"]
        openwork.point_at(self.desk, self.space, self.desk_repo)
        openwork.agree(self.desk, self.space, {})
        openwork.change(self.desk, self.space, ROAD)

    def look_both(self, times: int = 3) -> None:
        for _ in range(times):
            for daemon in (self.desk, self.laptop):
                daemon.both.look_all()

    def offer(self) -> dict[str, Any]:
        got = self.d.post(f"/spaces/{self.space}/both", json={"device": self.id(self.laptop)})
        assert got.status_code == 200, got.text
        self.laptop.both.look_all()
        [offer] = self.lap.get("/both/offers").json()["offers"]
        return dict(offer)

    def take(self, **more: Any) -> Any:
        return self.lap.post(f"/both/offers/{self.space}/take", json={"device": self.id(self.desk), **more})

    def together(self) -> None:
        offer = self.offer()
        assert self.take(path=str(self.laptop_repo), way=offer["digest"]).status_code == 201
        self.look_both()

    def _state(self, client: TestClient) -> str:
        [device] = client.get(f"/spaces/{self.space}/both").json()["devices"]
        return str(device["state"])

    def states_of_desk(self) -> str:
        return self._state(self.d)

    def states_of_laptop(self) -> str:
        return self._state(self.lap)

    def states(self) -> tuple[str, str]:
        return self.states_of_desk(), self.states_of_laptop()

    def facts(self, daemon: Daemon) -> list[str]:
        rows = daemon.store.query(
            "SELECT text FROM memory WHERE space_id = ? AND kind = 'fact'", (self.space,)
        )
        return [r["text"] for r in rows]

    def ask(self, who: Daemon, method: str, path: str, body: dict[str, Any] | None = None) -> Any:
        """A call as one computer makes it to the other."""
        keys, other = self.peers(who).keys, self.id(self.laptop if who is self.desk else self.desk)
        url, token = keys.url(other), keys.token(other)
        assert url is not None
        return call(url, method, path, body, token=token)


@pytest.fixture
def pair(tmp_path: Path) -> Iterator[Pair]:
    made = Pair(tmp_path)
    yield made
    made.close()

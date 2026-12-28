"""Two computers of one person with the same repository, over real sockets on loopback: the desk gives work,
the laptop does it with hands that a test moves. Only the agent and its sandbox are stood in for; the
listener, the bundles, the rows and git are the real ones."""

from __future__ import annotations

import threading
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.codes import Said
from athena.contracts import TryStatus
from athena.openwork import store as openwork
from athena.peer.listener import PeerHost
from athena.server import create_app
from athena.swarm import away, helping
from athena.swarm.away import AwayHands
from athena.swarm.hands import Heard, Order, Outcome, Room
from peer_kit import host
from runs_kit import git

TOKEN = "t"
H = {"Authorization": f"Bearer {TOKEN}"}
GRANTS = ["chat", "work"]


def until[T](check: Callable[[], T], timeout: float = 20.0) -> T:
    ends = time.monotonic() + timeout
    while not (got := check()):
        assert time.monotonic() < ends, "still not so"
        time.sleep(0.01)
    return got


def commit(repo: Path, onto: str, files: dict[str, str], *more: str) -> str:
    """A commit on `onto` (and `more`), on no branch, as hands leave one. Nothing on disk is touched."""
    tree = {line.split("\t")[1]: line.split("\t")[0] for line in git(repo, "ls-tree", onto).splitlines()}
    for name, text in files.items():
        at = repo.parent / "blob"
        at.write_text(text, encoding="utf-8")
        tree[name] = f"100644 blob {git(repo, 'hash-object', '-w', '--no-filters', str(at))}"
    feed = "".join(f"{what}\t{name}\n" for name, what in tree.items())
    listed = repo.parent / "tree"
    listed.write_bytes(feed.encode())
    import subprocess

    with listed.open("rb") as f:
        made = subprocess.run(["git", "mktree"], cwd=repo, stdin=f, capture_output=True, check=True)
    parents = [word for one in (onto, *more) for word in ("-p", one)]
    return git(repo, "commit-tree", made.stdout.decode().strip(), *parents, "-m", "work")


@dataclass
class Moved:
    """The helper's hands, moved by the test."""

    orders: list[Order] = field(default_factory=list)
    stopped: list[str] = field(default_factory=list)
    kept: dict[str, TryStatus | Outcome] = field(default_factory=dict)
    free: int = 3
    why: Said | None = None
    cannot: Said | None = None  # why the sandbox does not hold
    heard: dict[str, Heard] = field(default_factory=dict)

    def room(self, space_id: str) -> Room:
        return Room(self.free, self.why)

    def able(self) -> Said | None:
        return self.cannot

    def start(self, order: Order, heard: Heard) -> None:
        self.orders.append(order)
        self.heard[order.id] = heard

    def stop(self, order_id: str) -> None:
        self.stopped.append(order_id)

    def left(self, space_id: str) -> dict[str, TryStatus | Outcome]:
        return self.kept

    def say(self, came: TryStatus | Outcome, n: int = -1) -> None:
        order = self.orders[n]
        self.heard[order.id](order.id, came)

    def finish(self, files: dict[str, str] | None = None) -> str:
        order = self.orders[-1]
        head = commit(order.repo, order.base, files or {"new.py": "x = 1\n"})
        used = {"input_tokens": 10, "output_tokens": 2}
        checks = ({"command": "pytest -q tests/test_a.py", "ok": True, "tests": True},)
        self.say(Outcome("passed", head, used, checks, words="I did it"))  # type: ignore[arg-type]
        return head


@dataclass
class Heard2:
    """What the one who gave the order hears, in order."""

    said: list[TryStatus | Outcome] = field(default_factory=list)

    def __call__(self, order_id: str, came: TryStatus | Outcome) -> None:
        self.said.append(came)

    def outcomes(self) -> list[Outcome]:
        return [one for one in self.said if isinstance(one, Outcome)]

    def outcome(self, n: int = 1) -> Outcome:
        until(lambda: len(self.outcomes()) >= n)
        return self.outcomes()[n - 1]


class Pair:
    def __init__(self, root: Path) -> None:
        self.root = root
        first = root / "desk-repo"
        first.mkdir()
        git(first, "init", "-q", "-b", "main")
        git(first, "config", "core.autocrlf", "false")
        (first / "tests").mkdir()
        (first / "a.py").write_text("a = 1\n", encoding="utf-8")
        (first / "tests" / "test_a.py").write_text("def test_a():\n    assert True\n", encoding="utf-8")
        git(first, "add", "-A")
        git(first, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-qm", "first")
        git(root, "clone", "-q", str(first), "laptop-repo")
        self.desk_repo, self.laptop_repo = first, root / "laptop-repo"
        for repo in (self.desk_repo, self.laptop_repo):
            git(repo, "config", "user.name", "x")
            git(repo, "config", "user.email", "x@x")
        self.desk, self.laptop = Daemon.open(root / "desk"), Daemon.open(root / "laptop")
        self.desk.peers, self.laptop.peers = host(root / "p-desk"), host(root / "p-laptop")
        self.hands = Moved()
        self.laptop.helping = helping.Help(self.hands, self.hands)
        self.laptop.helping.bind(self.laptop)
        self.desk_client = TestClient(create_app(self.desk, TOKEN), headers=H)
        self.client = TestClient(create_app(self.laptop, TOKEN), headers=H)
        self.desk_space = self.adopt(self.desk, self.desk_repo)
        self.space = self.adopt(self.laptop, self.laptop_repo, checks=["pytest -q"])
        self.pair()
        self.agree()
        # the yardstick's commit, which only the desk has
        self.base = commit(self.desk_repo, git(self.desk_repo, "rev-parse", "HEAD"), {"yard.py": "y = 1\n"})
        self.ear = Heard2()

    @staticmethod
    def adopt(daemon: Daemon, folder: Path, **road: Any) -> str:
        space: str = daemon.spaces.create({"name": "Tiny"})["id"]
        openwork.point_at(daemon, space, folder)
        if road:
            openwork.change(daemon, space, road)
        return space

    @property
    def desk_host(self) -> PeerHost:
        assert self.desk.peers is not None
        return self.desk.peers

    @property
    def laptop_host(self) -> PeerHost:
        assert self.laptop.peers is not None
        return self.laptop.peers

    @property
    def desk_id(self) -> str:
        return self.desk_host.identity.identity.device_id

    @property
    def laptop_id(self) -> str:
        return self.laptop_host.identity.identity.device_id

    def pair(self, grants: list[str] | None = None) -> None:
        self.laptop_host.registry.admit(
            self.desk_id, name="Desk", kind="pc", grants=grants or GRANTS, token="tok-desk", expires_days=None
        )
        self.desk_host.registry.admit(
            self.laptop_id, name="Laptop", kind="pc", grants=GRANTS, token="tok-laptop", expires_days=None
        )
        self.laptop_host.reconcile()
        assert self.laptop_host.bound is not None
        self.laptop_host.port = self.laptop_host.bound[1]  # the same one again after it was away
        self.url = f"http://127.0.0.1:{self.laptop_host.port}"
        self.desk_host.keys.keep(self.laptop_id, self.url, "tok-desk")

    def agree(self, workers: int = 2, devices: list[str] | None = None) -> None:
        body = {"devices": [self.desk_id] if devices is None else devices, "workers": workers}
        got = self.client.post(f"/spaces/{self.space}/helping", json=body)
        assert got.status_code == 200, got.text

    def order(self, ident: str = "try_1", **over: Any) -> Order:
        given: dict[str, Any] = {
            "id": ident,
            "space_id": self.desk_space,
            "kind": "build",
            "title": "Add a thing",
            "done_when": "tests/test_a.py passes",
            "repo": self.desk_repo,
            "base": self.base,
            "area": ("src/",),
            "tests": ("tests/test_a.py",),
        }
        return Order(**{**given, **over})

    def away(self) -> AwayHands:
        return AwayHands(self.desk, self.laptop_id)

    def start(self, order: Order | None = None) -> None:
        """Gives an order and waits until the laptop's hands have it."""
        had = len(self.hands.orders)
        self.away().start(order or self.order(), self.ear)
        until(lambda: len(self.hands.orders) > had)

    def off(self) -> None:
        """The laptop is not there: its listener is closed, what runs on it goes on."""
        self.laptop_host._close_server()

    def on(self) -> None:
        self.laptop_host.reconcile()
        assert self.laptop_host.bound is not None

    def refs(self, repo: Path) -> str:
        return git(repo, "for-each-ref", "refs/athena")

    def close(self) -> None:
        for daemon in (self.desk, self.laptop):
            daemon.away.shutdown()
            daemon.helping.shutdown()
        for peers in (self.desk_host, self.laptop_host):
            peers.close()
        for daemon in (self.desk, self.laptop):
            daemon.store.close()


@pytest.fixture
def pair(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Pair]:
    monkeypatch.setattr(away, "POLL_S", 0.02)
    monkeypatch.setattr(away, "LATE_POLL_S", 0.02)
    before = set(threading.enumerate())
    made = Pair(tmp_path)
    yield made
    made.close()
    left = [t for t in threading.enumerate() if t not in before and t.name == "swarm-away" and t.is_alive()]
    assert not left, "a thread that follows a paired computer outlived its Athena"

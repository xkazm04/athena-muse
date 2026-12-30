"""Another computer of the person: its host on loopback and a seal held in memory, also one that may be
knocked on; and two whole Athenas, paired both ways."""

from __future__ import annotations

import socket
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import pytest

from athena.app import Daemon
from athena.memory import Memory
from athena.peer import replicate
from athena.peer.listener import PeerHost
from athena.peer.overlay import Overlay
from athena.server import create_app
from athena.store import Store

TOKEN = "t"


class MemorySeal:
    kind = "memory"

    def __init__(self) -> None:
        self.held: dict[str, str] = {}

    def seal(self, name: str, value: str) -> None:
        self.held[name] = value

    def unseal(self, name: str) -> str | None:
        return self.held.get(name)

    def holds(self, name: str) -> bool:
        return name in self.held

    def destroy(self, name: str) -> None:
        self.held.pop(name, None)


def host(root: Path, *, port: int = 0, now: Callable[[], datetime] | None = None) -> PeerHost:
    up = Overlay("up", "127.0.0.1")
    made = PeerHost(
        root,
        port=port,
        probe=lambda: up,
        seal=MemorySeal(),
        admit_loopback=True,
        now=now,
    )
    made.connecting.computers = lambda: ()  # no test asks this computer's own private network
    return made


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def knockable(
    root: Path, name: str, *, port: int | None = None, now: Callable[[], datetime] | None = None
) -> PeerHost:
    """A computer that is found by the person's others, all of one account, on a port that outlives it: closed
    and made again over the same folder it is that computer started again. It listens after ``reconcile`` or
    ``tick``; whom it asks is said by ``connecting.port``, the port of the other one."""
    made = host(root, port=port or free_port(), now=now)
    made.identity.rename(name)
    made.findable = lambda: True
    made.same_account = lambda _address: True
    return made


@dataclass
class Side:
    host: PeerHost
    memory: Memory
    store: Store
    puller: replicate.Puller


def side(root: Path) -> Side:
    store = Store(":memory:")
    memory = Memory(store)
    peers = host(root)
    peers.add_routes(replicate.peer_routes(peers, memory))
    return Side(peers, memory, store, replicate._PULLERS[peers])


class Two:
    """One person's desk and laptop, each a whole Athena with a listener of its own on loopback. Neither looks
    at the other by itself: a test says when (``look``)."""

    def __init__(self, root: Path) -> None:
        self.desk, self.laptop = Daemon.open(root / "desk"), Daemon.open(root / "laptop")
        named = {"Desk": self.desk, "Laptop": self.laptop}
        for name, daemon in named.items():
            daemon.peers = host(root / f"peer-{name}")
            create_app(daemon, TOKEN)  # each part puts what it has to say on the host
        for name, daemon in named.items():
            for other in (o for o in named.values() if o is not daemon):
                self.peers(other).registry.admit(
                    self.id(daemon),
                    name=name,
                    kind="pc",
                    grants=["chat"],
                    token=f"t-{name}",
                    expires_days=None,
                )
        for name, daemon in named.items():
            for other in (o for o in named.values() if o is not daemon):
                peers = self.peers(other)
                peers.reconcile()
                assert peers.bound is not None
                url = f"http://127.0.0.1:{peers.bound[1]}"
                self.peers(daemon).keys.keep(self.id(other), url, f"t-{name}")

    @staticmethod
    def peers(daemon: Daemon) -> PeerHost:
        assert daemon.peers is not None
        return daemon.peers

    def id(self, daemon: Daemon) -> str:
        return self.peers(daemon).identity.identity.device_id

    def look(self, daemon: Daemon) -> None:
        """One look at the other computer, as the presence probe takes it every half a minute."""
        self.peers(daemon).presence.probe_all()

    def close(self) -> None:
        for daemon in (self.desk, self.laptop):
            self.peers(daemon).close()
            daemon.store.close()


@pytest.fixture
def two(tmp_path: Path) -> Iterator[Two]:
    made = Two(tmp_path)
    yield made
    made.close()

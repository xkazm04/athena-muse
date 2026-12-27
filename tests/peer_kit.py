"""Another computer of the person: its host on loopback and a seal held in memory."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from athena.memory import Memory
from athena.peer import replicate
from athena.peer.listener import PeerHost
from athena.peer.overlay import Overlay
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

    def destroy(self, name: str) -> None:
        self.held.pop(name, None)


def host(root: Path) -> PeerHost:
    up = Overlay("up", "127.0.0.1")
    return PeerHost(root, port=0, probe=lambda: up, seal=MemorySeal(), admit_loopback=True)  # type: ignore[arg-type]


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

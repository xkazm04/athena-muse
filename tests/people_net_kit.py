"""People who share a project, each a whole daemon over its own data folder, its routes behind the bearer
through a client whose lifespan runs. With an overlay, its peer host binds loopback on a port fixed up front
(``admit_loopback``, the tests' stand-in for the overlay address, as ``tests/test_peer.py`` does), so the
address it gives with an invitation or a yes is the one it listens on, and envelopes travel between the two
over real sockets."""

from __future__ import annotations

import socket
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.connectors.seal import MemorySeal
from athena.contracts import Card
from athena.peer.listener import PeerHost
from athena.peer.overlay import Overlay
from athena.people import delivery, roster
from athena.people.keys import Keys, b64, unb64
from athena.server import create_app
from contract_kit import _py_keys
from records_kit import creator

TOKEN = "tok-people-loopback"
H = {"Authorization": f"Bearer {TOKEN}"}


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def until[T](check: Callable[[], T], timeout: float = 20.0) -> T:
    """``check()`` once it is truthy; the test fails when it never is."""
    deadline = time.monotonic() + timeout
    while True:
        got = check()
        if got:
            return got
        if time.monotonic() > deadline:
            raise AssertionError(f"still not so after {timeout} s: {check}")
        time.sleep(0.05)


def typed(name: str, data: Any) -> Any:
    """``data`` has the keys of the contract's ``name``: every required one, and no other."""
    keys = _py_keys(name)
    assert isinstance(data, dict), data
    assert {k for k, optional in keys.items() if not optional} <= set(data) <= set(keys), (name, data)
    return data


class Person:
    """One person's Athena over its own data folder (see the module's docstring)."""

    def __init__(self, root: Path, name: str, *, overlay: bool = True) -> None:
        self.name = name
        self.root = root
        self.daemon = Daemon.open(root / name)
        self.port = 0
        self.host: PeerHost | None = None
        if overlay:
            self.port = free_port()
            up = Overlay("up", "127.0.0.1")
            self.host = PeerHost(
                root / f"{name}-peer",
                port=self.port,
                probe=lambda: up,
                seal=MemorySeal(),
                admit_loopback=True,
                tick_s=0.05,
            )
            self.daemon.peers = self.host
        # Whether she listens is about the people here, not about computers of her own (ADR 0201).
        self.daemon.usage.params.set("devices_findable", False)
        app = create_app(self.daemon, TOKEN)
        self.by_hand = threading.Lock()  # held: this person's deliverer begins no round
        if (running := delivery.deliverer_of(self.daemon)) is not None:
            real = running.round

            def round_() -> delivery.Pass:
                with self.by_hand:
                    return real()

            running.round = round_  # type: ignore[method-assign]
        self.client = TestClient(app, headers=H)
        self.client.__enter__()  # the lifespan: the peer host, its tick and the deliverer start

    @property
    def store(self) -> Any:
        return self.daemon.store

    @property
    def keys(self) -> Keys:
        return roster.keys_for(self.daemon)

    @property
    def fp(self) -> str:
        return self.keys.fingerprint

    def _ok(self, answer: Any) -> Any:
        assert 200 <= answer.status_code < 300, answer.text
        return answer.json()

    def get(self, path: str) -> Any:
        return self._ok(self.client.get(path))

    def post(self, path: str, body: dict[str, Any] | None = None) -> Any:
        return self._ok(self.client.post(path, json=body if body is not None else {}))

    def delete(self, path: str) -> Any:
        return self._ok(self.client.delete(path))

    def cards(self) -> list[Card]:
        return [c for c in self.daemon.gate.list("waiting") if c["action"] == "people_admit"]

    def space_of(self, share: str) -> str:
        found = roster.project(self.store, share)
        assert found is not None
        return str(found["space_id"])

    def creators(self, space: str) -> set[tuple[str, str]]:
        """Each creator record's name and who wrote it: a member's fingerprint, or ``here``."""
        rows = self.daemon.records.latest(space, "creator")
        out = set()
        for r in rows:
            origin = r.get("origin", {})
            out.add((str(r["body"]["name"]), origin["ref"] if origin.get("kind") == "member" else "here"))
        return out

    def standing(self, share: str) -> dict[str, dict[str, Any]]:
        """How each person's copy of a shared project stands, by name, as the status route says it."""
        items = typed("ProjectsAnswer", self.get("/people/projects"))["items"]
        found = [typed("SharedProject", i) for i in items if i["share_id"] == share]
        return {p["name"]: typed("PersonSync", p) for f in found for p in f["people"]}

    def close(self) -> None:
        self.client.__exit__(None, None, None)
        self.daemon.store.close()


@pytest.fixture
def people(tmp_path: Path) -> Iterator[Callable[..., Person]]:
    made: list[Person] = []

    def make(name: str, *, overlay: bool = True) -> Person:
        made.append(Person(tmp_path, name, overlay=overlay))
        return made[-1]

    yield make
    for person in made:
        person.close()


def carry(src: Person, dst: Person, *, to: str | None = None) -> tuple[Any, Any]:
    """What waits at ``src`` (for ``to`` alone when given), exported to a bundle file in ``src``'s
    folder, and that file read through ``dst``'s import route."""
    out = typed("BundleAnswer", src.post("/people/bundles/export", {"to_fp": to} if to else {}))
    path = src.root / f"{src.name}-{time.monotonic_ns()}.bundle"
    path.write_bytes(unb64(out["bundle_b64"]))
    got = typed("BundleAnswer", dst.post("/people/bundles/import", {"bundle_b64": b64(path.read_bytes())}))
    return out, got


def shared(owner: Person, *names: str, project: str = "Album") -> tuple[str, str]:
    """A project of the owner's holding a creator per name, shared; answers (space, share)."""
    space = owner.daemon.spaces.create({"name": project})["id"]
    owner.daemon.records.set_kinds(space, {"kinds": ["creator"]})
    for name in names:
        owner.daemon.records.put(
            space, "creator", creator(name, f"https://youtube.example/@{name}"), "person"
        )
    made = typed("ShareAnswer", owner.post(f"/people/projects/{space}/share", {"name": "Olga"}))
    return space, made["share_id"]


def join_by_bundles(owner: Person, guest: Person, share: str, name: str = "Ada") -> None:
    """Invite, import, accept and the owner's signed card, with every envelope carried as a file: no deliverer
    goes round meanwhile, or it brings them first and the file has nothing left to carry."""
    with owner.by_hand, guest.by_hand:
        _join(owner, guest, share, name)


def _join(owner: Person, guest: Person, share: str, name: str) -> None:
    made = owner.post("/people/invites", {"share_id": share, "role": "contributor"})
    offer = typed("OfferItem", guest.post("/people/offers/import", {"envelope": made["envelope"]}))
    assert offer["state"] == "invited"
    guest.post(f"/people/offers/{made['invite_id']}/accept", {"name": name})
    carry(guest, owner)
    [card] = owner.cards()
    owner.post(f"/decisions/{card['id']}", {"verdict": "approve"})
    carry(owner, guest)
    assert roster.my_state(guest.store, share, guest.fp) == "active"

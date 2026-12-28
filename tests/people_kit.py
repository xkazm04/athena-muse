"""People who share a project, each a whole Athena, for the people protocol's tests (ADR 0066, ADR 0070).

``Side`` is one person's daemon, over its own data folder. ``exchange`` is one round trip between two of
them as two computers on one overlay make it; ``hand`` is a bundle file, given to whoever it is for.
Nothing here reaches into the protocol: a side says and hears only what ``sync`` and ``inbound`` do."""

from __future__ import annotations

import json
import shutil
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.contracts import Card, FileItem, RecordItem, RecordKind
from athena.people import inbound, items, links, members, parcel, roster, streams, sync
from athena.people.inbound import Received
from athena.people.keys import Keys
from athena.people.wire import DIRECT_MAX_BYTES, Envelope, Refusal

DAY = "2027-05-01T18:00:00Z"


class Side:
    """One person's Athena, its signed cards run as the app runs them."""

    def __init__(self, name: str, root: Path) -> None:
        self.name = name
        self.root = root / name
        self.kept = root / f"backup-{name}"
        self.open()

    def open(self) -> None:
        self.daemon = Daemon.open(self.root)
        daemon = self.daemon
        daemon.gate.set_executor(lambda card: turn.execute(daemon, card))
        self.keys: Keys = roster.keys_for(daemon)

    def close(self) -> None:
        self.daemon.store.close()

    def back_up(self) -> None:
        """Keep this computer's data folder as it is now, over the last one kept."""
        self.store.checkpoint()
        shutil.rmtree(self.kept, ignore_errors=True)
        shutil.copytree(self.root, self.kept)

    def put_back(self) -> None:
        """This computer from its last backup: whatever it did since, it does not know."""
        self.close()
        shutil.rmtree(self.root)
        shutil.copytree(self.kept, self.root)
        self.open()

    @property
    def store(self) -> Any:
        return self.daemon.store

    @property
    def fp(self) -> str:
        return self.keys.fingerprint

    def space(self, share: str) -> str:
        found = roster.project(self.store, share)
        assert found is not None, f"{self.name} has no copy"
        return str(found["space_id"])

    def state(self, share: str, who: Side | None = None) -> str | None:
        return roster.my_state(self.store, share, (who or self).fp)

    def cards(self) -> list[Card]:
        return [c for c in self.daemon.gate.list("waiting") if c["action"] == "people_admit"]

    # what the person does

    def put(
        self, share: str, kind: RecordKind, body: dict[str, Any], by: Any = "person", **kw: Any
    ) -> RecordItem:
        return self.daemon.records.put(self.space(share), kind, body, by, **kw)

    def note(self, share: str, title: str, text: str, key: str | None = None) -> RecordItem:
        return self.put(share, "note", {"title": title, "text": text, "key": key or title})

    def event(self, share: str, title: str, **more: Any) -> RecordItem:
        body = {"title": title, "starts_at": DAY, "status": "planned", "key": title, **more}
        return self.put(share, "event", body)

    def file(self, share: str, name: str, data: bytes) -> FileItem:
        space = self.space(share)
        staged = self.daemon.files.incoming(space) / f"staged-{name}"
        staged.write_bytes(data)
        return self.daemon.files.ingest(space, staged, name, "made here")

    # what the copy holds

    def records(self, share: str, kind: RecordKind | None = None) -> list[RecordItem]:
        return self.daemon.records.every(self.space(share), kind)

    def found(self, share: str, kind: RecordKind, field: str, value: str) -> RecordItem:
        got = [r for r in self.records(share, kind) if r["body"].get(field) == value]
        assert len(got) == 1, (self.name, kind, value, got)
        return got[0]

    def holds(self, share: str) -> dict[str, Any]:
        """What stands in this copy, named as the wire names it, so two copies can be compared."""
        space, out = self.space(share), {}
        for r in self.records(share):
            held = items.by_key(self.store, share, r["kind"], r["key"])
            body = items.to_wire(self.store, share, space, self.fp, r["kind"], dict(r["body"]))
            name = held.item if held is not None else f"here only: {r['kind']} {r['key']}"
            out[name] = json.dumps([r["kind"], body], sort_keys=True)
        for f in self.daemon.files.list(space):
            path = self.daemon.files.path(f)
            out[items.file_item(f["sha256"])] = f"{f['sha256']} {path.stat().st_size}"
        return out

    def sent(self, kind: str = "record") -> list[Envelope]:
        """This side's own envelopes of a type, as its log keeps them."""
        rows = self.store.query(
            "SELECT envelope FROM people_log WHERE author_fp = ? AND type = ? ORDER BY seq", (self.fp, kind)
        )
        return [json.loads(r["envelope"]) for r in rows]

    # what its Athena says and hears

    def says(self, share: str, to: Side, room: int = DIRECT_MAX_BYTES) -> sync.Going | None:
        streams.publish_all(self.daemon)
        return sync.compose(self.daemon, share, to.fp, room, straight=True)

    def hears(self, sealed: bytes) -> Received | Refusal | None:
        return inbound.receive(self.daemon, sealed)

    def bundle(self, to: Side | None = None, *, again: bool = False, **kw: Any) -> bytes:
        return sync.export(self.daemon, to.fp if to is not None else None, again=again, **kw).raw

    def reads(self, raw: bytes) -> list[Received | Refusal]:
        got = [self.hears(p) for p in (parcel.unbundle(raw) if raw else [])]
        return [g for g in got if g is not None]


def refusals(got: list[Received | Refusal]) -> list[str]:
    """Every refusal's word, whether of a parcel or of an envelope in one."""
    out: list[str] = []
    for g in got:
        out += [r["error"] for r in g.refused] if isinstance(g, Received) else [g["error"]]
    return out


def exchange(a: Side, b: Side, share: str, *, rounds: int = 200) -> list[Received | Refusal]:
    """``a`` reaches ``b`` straight, for as long as either has more."""
    got: list[Received | Refusal] = []
    for _ in range(rounds):
        going = a.says(share, b)
        if going is None:
            return got
        there = b.hears(going.sealed)
        assert there is not None
        got.append(there)
        if not isinstance(there, Received):
            return got
        before = links.standing_mark(a.store, share, b.fp)
        sync.went(a.store, going, straight=True)
        back = b.says(share, a)
        assert back is not None
        sync.went(b.store, back, straight=True)
        here = a.hears(back.sealed)
        assert here is not None
        got.append(here)
        if not isinstance(here, Received):
            return got
        moved = here.placed or here.grew or links.standing_mark(a.store, share, b.fp) != before
        if not (moved and (here.placed or here.grew or sync.has_news(a.store, share, b.fp))):
            return got
    raise AssertionError("two sides never finished")


def settle(share: str, owner: Side, *others: Side, rounds: int = 3) -> list[Received | Refusal]:
    """Everyone reaches the owner until what one wrote is with the rest."""
    got: list[Received | Refusal] = []
    for _ in range(rounds):
        for other in others:
            got += exchange(other, owner, share)
    return got


def hand(a: Side, b: Side, **kw: Any) -> list[Received | Refusal]:
    """A bundle ``a`` made, read by ``b``."""
    return b.reads(a.bundle(**kw))


def share(owner: Side, name: str = "Summer party") -> str:
    space = owner.daemon.spaces.create({"name": name})["id"]
    return streams.share(owner.daemon, space, owner.name)


def say_yes(owner: Side, guest: Side, share_id: str, role: str = "contributor") -> Envelope:
    made = members.invite(owner.store, owner.keys, share_id, role, 7)
    offer = members.import_offer(guest.store, guest.fp, made["envelope"])
    assert "error" not in offer, offer
    return members.accept_offer(guest.store, guest.keys, made["invite_id"], guest.name)


def sign(owner: Side) -> None:
    for card in owner.cards():
        owner.daemon.gate.resolve(card["id"], "approve")


def join(owner: Side, guest: Side, share_id: str, role: str = "contributor") -> None:
    """Invite, say yes, sign, and carry the project over."""
    say_yes(owner, guest, share_id, role)
    exchange(guest, owner, share_id)
    sign(owner)
    exchange(guest, owner, share_id)
    assert guest.state(share_id) == "active"


@pytest.fixture
def people(tmp_path: Path) -> Iterator[Callable[..., list[Side]]]:
    """Makes people who may share a project, each a whole Athena over its own folder."""
    made: list[Side] = []

    def make(*names: str) -> list[Side]:
        fresh = [Side(n, tmp_path) for n in names]
        made.extend(fresh)
        return fresh

    yield make
    for side in made:
        side.close()

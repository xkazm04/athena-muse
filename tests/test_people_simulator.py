"""Many people, everything that goes wrong between them, and one question: do their copies end up the
same (ADR 0070)?

Each seed plays a few hundred random acts on three to five whole Athenas: writing, revising someone
else's record, removing, sharing files; direct exchanges cut off half way; bundles lost, read twice, read
late or in the wrong order; a crash inside the door; a computer put back from a backup; people leaving,
being removed and coming back. Then the network works, and what must hold is checked. A seed that fails
fails the same way every time: ``ATHENA_PEOPLE_SEEDS=5000:5200`` runs others."""

from __future__ import annotations

import contextlib
import os
import random
import shutil
import sqlite3
from pathlib import Path
from typing import Any

import pytest

from athena.errors import ApiError
from athena.people import blobs, inbound, links, log, members, roster, sync
from athena.people.inbound import Received
from people_kit import DAY, Side, exchange, join, say_yes, settle, share, sign

SECRET = "only-on-this-computer"


def seeds() -> list[int]:
    first, _, last = os.environ.get("ATHENA_PEOPLE_SEEDS", "0:12").partition(":")
    return list(range(int(first), int(last)))


class Crash(sqlite3.OperationalError):
    """The computer stopped here."""


class World:
    def __init__(self, seed: int, tmp: Path, monkeypatch: pytest.MonkeyPatch) -> None:
        self.dice = random.Random(seed)
        self.tmp = tmp
        names = ["Olga", "Ada", "Bo", "Cy", "Di"][: self.dice.randint(3, 5)]
        self.owner, *self.others = [Side(n, tmp) for n in names]
        self.sides = [self.owner, *self.others]
        self.share = share(self.owner)
        self.viewer = self.others[-1] if self.dice.random() < 0.4 else None
        self.count = 0
        self.mail: list[tuple[Side, bytes]] = []  # bundles on their way
        self.backups: dict[str, Path] = {}
        self.fuse = 0  # placements until the computer stops
        self.out: dict[str, set[str]] = {}  # name -> words written while they were not in
        place = log.place

        def placing(*args: Any, **kw: Any) -> None:
            if self.fuse:
                self.fuse -= 1
                if not self.fuse:
                    raise Crash("stopped")
            place(*args, **kw)

        monkeypatch.setattr(inbound.log, "place", placing)

    # --- who is who

    def role(self, side: Side) -> str:
        return "viewer" if side is self.viewer else "contributor"

    def writers(self) -> list[Side]:
        return [s for s in self.sides if s.state(self.share) == "active" and s is not self.viewer]

    def member(self) -> Side | None:
        inside = [s for s in self.others if s.state(self.share) == "active"]
        return self.dice.choice(inside) if inside else None

    def word(self, by: Side) -> str:
        self.count += 1
        word = f"word-{self.count}-{by.name}"
        for name, words in self.out.items():
            if name != by.name:
                words.add(word)
        return word

    # --- acts

    def write(self) -> None:
        side = self.dice.choice(self.writers())
        kind, n = (
            self.dice.choice(("note", "event", "rsvp", "creator", "track", "stat")),
            self.dice.randint(1, 4),
        )
        if kind == "note":
            files = [f["id"] for f in side.daemon.files.list(side.space(self.share))]
            body: dict[str, Any] = {"title": f"n{n}", "text": self.word(side), "key": f"n{n}"}
            if files and self.dice.random() < 0.5:
                body["files"] = [self.dice.choice(files)]
        elif kind == "event":
            body = {"title": self.word(side), "starts_at": DAY, "status": "planned", "key": f"e{n}"}
        elif kind == "rsvp":
            events = side.records(self.share, "event")
            if not events:
                return
            body = {"event_key": self.dice.choice(events)["key"], "answer": "yes", "note": self.word(side)}
        elif kind == "creator":
            body = {"name": self.word(side), "channel_url": f"https://c.example/{n}", "followed": True}
        elif kind == "track":
            made = side.records(self.share, "creator")
            body = {
                "url": f"https://t.example/{n}",
                "title": self.word(side),
                "found_at": DAY,
                "creator_key": self.dice.choice(made)["key"] if made else "https://c.example/none",
            }
        else:
            body = {"metric": f"m{n}", "value": self.count, "measured_at": DAY}
        side.put(self.share, kind, body)  # type: ignore[arg-type]

    def from_a_site(self) -> None:
        side = self.dice.choice(self.writers())
        body = {"metric": SECRET, "value": self.count, "measured_at": DAY}
        with contextlib.suppress(ApiError):  # one that would revise a person's record is refused
            side.put(self.share, "stat", body, "routine", origin={"kind": "site", "ref": "https://s.example"})

    def revise(self) -> None:
        """Change a note or an event, whoever wrote it."""
        side = self.dice.choice(self.writers())
        found = side.records(self.share, "note") + side.records(self.share, "event")
        if found:
            r = self.dice.choice(found)
            field = "text" if r["kind"] == "note" else "title"
            side.put(self.share, r["kind"], {**r["body"], field: self.word(side), "key": r["key"]})

    def remove(self) -> None:
        side = self.dice.choice(self.writers())
        found = side.records(self.share)
        if found:
            side.daemon.records.remove(self.dice.choice(found)["id"])

    def add_file(self) -> None:
        side = self.dice.choice(self.writers())
        size = self.dice.choice((0, 10, 30_000, 200_000))
        data = self.dice.randbytes(size) if size else b""
        side.file(self.share, f"f{self.count}.bin", data)

    def drop_file(self) -> None:
        side = self.dice.choice(self.writers())
        kept = side.daemon.files.list(side.space(self.share))
        if kept:
            side.daemon.files.remove(side.space(self.share), self.dice.choice(kept)["id"])

    def talk(self) -> None:
        """One direct round trip, any part of which may be lost, or stop one of the two computers."""
        guest = self.dice.choice(self.others)
        if not guest.store.query("SELECT 1 FROM people_projects UNION SELECT 1 FROM people_links"):
            return
        a, b = (guest, self.owner) if self.dice.random() < 0.7 else (self.owner, guest)
        room = self.dice.choice((6_000, 60_000, 4_000_000))
        going = a.says(self.share, b, room)
        if going is None or self.dice.random() < 0.15:
            return
        if self.dice.random() < 0.1:
            self.fuse = self.dice.randint(1, 8)
        try:
            there = b.hears(going.sealed)
            if not isinstance(there, Received) or self.dice.random() < 0.15:
                return
            sync.went(a.store, going, straight=True)
            back = b.says(self.share, a, room)
            if back is not None:
                sync.went(b.store, back, straight=True)
                a.hears(back.sealed)
        except Crash:
            pass
        finally:
            self.fuse = 0

    def post(self) -> None:
        side = self.dice.choice(self.sides)
        raw = side.bundle(
            limit=self.dice.choice((9_000, 100_000, 64_000_000)), again=self.dice.random() < 0.1
        )
        if raw:
            for to in self.sides:
                if to is not side:
                    self.mail.append((to, raw))

    def fetch(self) -> None:
        """Read some bundle on its way: any one, and perhaps not for the last time."""
        if not self.mail:
            return
        n = self.dice.randrange(len(self.mail))
        to, raw = self.mail[n]
        if self.dice.random() < 0.8:
            self.mail.pop(n)
        if self.dice.random() < 0.2:
            return  # lost
        if self.dice.random() < 0.1:
            self.fuse = self.dice.randint(1, 8)
        try:
            to.reads(raw)
        except Crash:
            pass
        finally:
            self.fuse = 0

    def back_up(self) -> None:
        side = self.dice.choice(self.sides)
        side.store.checkpoint()
        kept = self.tmp / f"backup-{side.name}"
        shutil.rmtree(kept, ignore_errors=True)
        shutil.copytree(side.root, kept)
        self.backups[side.name] = kept

    def restore(self) -> None:
        if not self.backups or self.dice.random() < 0.5:
            return
        name = self.dice.choice(sorted(self.backups))
        side = next(s for s in self.sides if s.name == name)
        side.close()
        shutil.rmtree(side.root)
        shutil.copytree(self.backups[name], side.root)
        side.open()
        if side is self.owner:
            self.out.clear()  # it no longer knows whom it removed

    def go(self) -> None:
        side = self.member()
        if side is None or self.dice.random() < 0.5:
            return
        if self.dice.random() < 0.5:
            members.leave(side.store, side.keys, self.share)
        elif self.owner.state(self.share, side) == "active":
            members.remove_member(self.owner.store, self.owner.keys, self.share, side.fp)
            self.out.setdefault(side.name, set())

    def come(self) -> None:
        """Someone the two sides do not both count in is invited (again)."""
        for side in self.others:
            here, there = side.state(self.share), self.owner.state(self.share, side)
            if here == there and here in ("active", "pending"):
                continue
            if here is None and side.store.query("SELECT 1 FROM people_links") and there == "pending":
                continue  # waiting for the first answer
            say_yes(self.owner, side, self.share, self.role(side))
            return

    def let_in(self) -> None:
        for card in self.owner.cards():
            self.out.pop(str(card["args"]["name"]), None)
        sign(self.owner)

    def play(self, acts: int) -> None:
        menu = (
            [self.write] * 8
            + [self.revise] * 5
            + [self.remove] * 2
            + [self.add_file] * 2
            + [self.talk] * 14
            + [self.post] * 3
            + [self.fetch] * 5
            + [self.from_a_site, self.drop_file, self.back_up, self.restore, self.go, self.come, self.let_in]
        )
        for _ in range(acts):
            self.dice.choice(menu)()
            for name in self.out:
                self.leaks(name)

    def leaks(self, name: str) -> None:
        """Nothing written after someone was removed is on their computer."""
        side = next(s for s in self.sides if s.name == name)
        if self.out[name]:
            word = max(self.out[name], key=lambda w: int(w.split("-")[1]))
            assert not side.store.query("SELECT 1 FROM records WHERE body LIKE ?", (f"%{word}%",))

    # --- the end

    def everyone_in(self) -> None:
        for _ in range(12):
            for side in self.others:
                if side.store.query("SELECT 1 FROM people_projects UNION SELECT 1 FROM people_links"):
                    exchange(side, self.owner, self.share)
            self.come()
            self.let_in()
        assert [s.state(self.share) for s in self.others] == ["active"] * len(self.others)
        assert [self.owner.state(self.share, s) for s in self.others] == ["active"] * len(self.others)

    def check(self) -> None:
        settle(self.share, self.owner, *self.others, rounds=4)
        whole = self.owner.holds(self.share)
        ours = {k: v for k, v in whole.items() if SECRET not in v}
        for side in self.others:
            theirs = {k: v for k, v in side.holds(self.share).items() if SECRET not in v}
            odd = {
                k: (theirs.get(k), ours.get(k)) for k in theirs.keys() | ours if theirs.get(k) != ours.get(k)
            }
            assert not odd, side.name
        for side in self.sides:
            assert not side.store.query("SELECT 1 FROM people_log WHERE turn IS NULL"), "held for ever"
            for sha in links.wants(side.store, self.share):  # bytes nobody has: lost with a restored disk
                assert not any(blobs.kept(s.daemon.files, s.space(self.share), sha) for s in self.sides)
            assert not side.store.query("SELECT 1 FROM people_owed")
            assert not side.store.query("SELECT 1 FROM people_log WHERE envelope LIKE ?", (f"%{SECRET}%",))
            heads = log.heads(side.store, self.share)
            assert heads == log.heads(self.owner.store, self.share), side.name
            for peer in roster.spoken_to(side.store, roster.project(side.store, self.share), side.fp):  # type: ignore[arg-type]
                assert sync.standing(side.store, self.share, peer)[0] == "up_to_date"


@pytest.mark.parametrize("seed", seeds())
def test_every_copy_comes_to_hold_the_same(
    seed: int, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    world = World(seed, tmp_path, monkeypatch)
    try:
        for side in world.others[: world.dice.randint(1, len(world.others))]:
            join(world.owner, side, world.share, world.role(side))
        world.play(250)
        world.everyone_in()
        world.check()
    finally:
        for side in world.sides:
            side.close()

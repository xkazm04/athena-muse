"""A world of three to five people who share a project, played by dice (ADR 0070): the worlds of
``test_people_simulator`` and the bugs of ``test_people_planted``.

A world writes, revises and removes, loses and repeats what is said, stops computers and puts them back from
backups, and looks at its rules as it goes. A rule that does not hold is ``orders_kit.Broken`` with the
rule's name (the constants below), so a test can tell the rule that found a bug from the harness falling over.

It also counts the **named situations it met** (``SITUATIONS``), each where it took effect and not where the
dice asked for it: a bundle read twice counts when the second reading held something already here.

One seed is one story. Keys, ids and salts come from the seed too: which of two versions stands, and so what
there is to change next, hangs on the fingerprints. ``hears`` doubles some parcels, with dice of its own.
"""

from __future__ import annotations

import contextlib
import json
import random
import secrets
import sqlite3
import threading
from collections import Counter, defaultdict
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import AbstractContextManager
from pathlib import Path
from typing import Any, NamedTuple

import pytest
from nacl import signing

from athena.errors import ApiError
from athena.people import blobs, inbound, links, log, members, parcel, roster, sync
from athena.people.inbound import Received
from athena.people.wire import Envelope, Parcel, Refusal
from orders_kit import Broken
from people_kit import DAY, Side, exchange, join, say_yes, settle, share, sign

SECRET = "only-on-this-computer"
ACTS = 250
TWICE = 0.15  # of the parcels heard, how many come by two ways at once

# --- the rules, as a break names them

SAME = "every copy holds the same"
SAME_LOG = "every copy has the same envelopes"
UP_TO_DATE = "everyone is told to be up to date"
HONEST = "a copy that waits for an envelope does not say up to date"
NOTHING_WAITS = "nothing waits for ever"
NO_LEAK = "nothing written after a removal reaches the one removed"
STAYS_OUT = "only a signed card lets someone back in"
STAYS_HOME = "what a site said stays home"
EARLY = "what came early takes effect once the gap is closed"
DOOR = "a parcel is taken or refused, and breaks nothing"
ONE_CARD = "one yes asks the owner once"
ONE_VERDICT = "what the owner took once is not refused later"
SAME_PEOPLE = "every copy agrees on who is in"
EVERYONE_IN = "whoever is invited again gets in"

# --- the situations

RESTORED = "a computer put back from a backup"
CRASHED = "a crash inside the door"
READ_TWICE = "a bundle read twice"
READ_LATE = "a bundle read late"
OUT_OF_ORDER = "a bundle read out of order"
LOST = "a bundle lost"
CUT_OFF = "an exchange cut off half way"
FILLED = "a record held for a gap and filled later"
REFUSED = "a refusal"
REMOVED = "a removal"
CAME_BACK = "a coming back"
FILE_GOT = "a file asked for and got"
TWO_WAYS = "the same parcel by two ways at once"
TWO_WAYS_YES = "a yes by two ways at once"
TWO_WAYS_WELCOME = "a first welcome by two ways at once"
ONE_NUMBER = "two envelopes under one number"
WELCOME_BACK = "the owner's forgotten welcome back, naming someone removed since"
REMOVAL_BACK = "the owner's forgotten removal back, of someone in again or not known"
GAP_CLOSED = "a gap only a lost disk left, closed by its author"
NOT_KNOWN_YET = "a change to a record of someone the owner forgot"

SITUATIONS = (
    RESTORED,
    CRASHED,
    READ_TWICE,
    READ_LATE,
    OUT_OF_ORDER,
    LOST,
    CUT_OFF,
    FILLED,
    REFUSED,
    REMOVED,
    CAME_BACK,
    FILE_GOT,
    TWO_WAYS,
    TWO_WAYS_YES,
    TWO_WAYS_WELCOME,
    ONE_NUMBER,
    WELCOME_BACK,
    REMOVAL_BACK,
    GAP_CLOSED,
    NOT_KNOWN_YET,
)


class Crash(sqlite3.OperationalError):
    """The computer stopped here."""


class Stuck(BaseException):
    """The harness itself cannot go on. No ``Exception``, or the door would seem to have broken."""


class Bundle(NamedTuple):
    to: Side
    by: Side
    n: int  # which of the world's it is, in the order they were made
    raw: bytes


class Turns:
    """Two threads of which one runs at a time. At every step out of a transaction the dice say which of the
    two goes on, so what overlaps is the seed's and not the computer's."""

    def __init__(self, dice: random.Random) -> None:
        self.dice = dice
        self.running = 0
        self.done = [False, False]
        self.overlapped = False
        self.changed = threading.Condition()
        self.me = threading.local()

    def run(self, first: Callable[[], Any], second: Callable[[], Any]) -> list[Any]:
        def go(n: int, what: Callable[[], Any]) -> Any:
            self.me.n = n
            try:
                self._until(n)
                return what()
            finally:
                with self.changed:
                    self.done[n], self.running = True, 1 - n
                    self.changed.notify_all()

        with ThreadPoolExecutor(2) as pool:
            return [f.result() for f in [pool.submit(go, 0, first), pool.submit(go, 1, second)]]

    def step(self, *, stuck: bool = False) -> None:
        """The other one may go on here; it must when this one is ``stuck`` behind it."""
        n = getattr(self.me, "n", None)
        if n is None or self.done[1 - n] or not (stuck or self.dice.random() < 0.5):
            return
        with self.changed:
            self.overlapped, self.running = True, 1 - n
            self.changed.notify_all()
        self._until(n)

    def _until(self, n: int) -> None:
        with self.changed:
            if not self.changed.wait_for(lambda: self.running == n, timeout=30):
                raise Stuck("the two threads wait for each other")


class TurnLock:
    """The door's own lock, for threads that take turns: one that has to wait lets the other one go on."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.turns: Turns | None = None

    def __enter__(self) -> None:
        while not self.lock.acquire(blocking=False):
            if self.turns is None:
                raise Stuck("nobody else is at the door")
            self.turns.step(stuck=True)

    def __exit__(self, *_: object) -> None:
        self.lock.release()


@contextlib.contextmanager
def taking_turns(side: Side, turns: Turns, door: TurnLock) -> Iterator[None]:
    """Each statement and each transaction of ``side``'s store is a step, but none inside a transaction,
    where nobody else could go on."""
    store = side.store
    query, tx = store.query, store.tx

    def asking(*args: Any, **kw: Any) -> Any:
        if not store._depth:
            turns.step()
        return query(*args, **kw)

    def writing() -> AbstractContextManager[sqlite3.Connection]:
        if not store._depth:
            turns.step()
        begun: AbstractContextManager[sqlite3.Connection] = tx()
        return begun

    store.query, store.tx, door.turns = asking, writing, turns
    try:
        yield
    finally:
        del store.query, store.tx
        door.turns = None


class Player(Side):
    """A side whose world watches its door."""

    def __init__(self, name: str, root: Path, world: World) -> None:
        self.world = world
        super().__init__(name, root)

    def hears(self, sealed: bytes) -> Received | Refusal | None:
        return self.world.hear(self, sealed, super().hears)


class World:
    def __init__(self, seed: int, tmp: Path, monkeypatch: pytest.MonkeyPatch) -> None:
        self.dice = random.Random(seed)
        self.ways = random.Random(f"{seed} ways")
        self.met: Counter[str] = Counter()
        self.told: list[str] = []  # the acts so far
        self._pin(random.Random(f"{seed} ids"), monkeypatch)
        names = ["Olga", "Ada", "Bo", "Cy", "Di"][: self.dice.randint(3, 5)]
        self.sides = [Player(n, tmp, self) for n in names]
        self.owner, *self.others = self.sides
        self.share = share(self.owner)
        self.viewer = self.others[-1] if self.dice.random() < 0.4 else None
        self.count = 0
        self.made = 0  # bundles so far
        self.mail: list[Bundle] = []  # on their way
        self.backed_up: set[str] = set()
        self.took: set[str] = set()  # envelopes the owner ever took, also before a backup was put back
        self.out: dict[str, set[str]] = {}  # name -> words written while they were not in
        self.away: set[str] = set()  # who left or was removed and is not back yet
        self.read: dict[str, dict[int, str]] = defaultdict(dict)  # name -> bundles read: number -> from
        self.asked: dict[str, set[str]] = defaultdict(set)  # name -> files whose bytes they asked for
        #: name -> author -> number -> the envelopes that came to them under it
        self.came: dict[str, dict[str, dict[int, set[str]]]] = defaultdict(
            lambda: defaultdict(lambda: defaultdict(set))
        )

    def _pin(self, ids: random.Random, monkeypatch: pytest.MonkeyPatch) -> None:
        """What the protocol draws comes from the seed, a computer may stop at a placement, and the door's
        lock knows of the turns."""
        self.fuse = 0  # placements until the computer stops
        self.door = TurnLock()
        place = log.place

        def placing(*args: Any, **kw: Any) -> None:
            if self.fuse:
                self.fuse -= 1
                if not self.fuse:
                    raise Crash("stopped")
            place(*args, **kw)

        monkeypatch.setattr(log, "place", placing)
        monkeypatch.setattr(inbound, "_DISK", self.door)
        monkeypatch.setattr(secrets, "token_hex", lambda n=32: ids.randbytes(n).hex())
        monkeypatch.setattr(
            signing.SigningKey, "generate", staticmethod(lambda: signing.SigningKey(ids.randbytes(32)))
        )

    def close(self) -> None:
        for side in self.sides:
            side.close()

    # --- who is who

    def role(self, side: Side) -> str:
        return "viewer" if side is self.viewer else "contributor"

    def writers(self) -> list[Player]:
        return [s for s in self.sides if s.state(self.share) == "active" and s is not self.viewer]

    def member(self) -> Player | None:
        inside = [s for s in self.others if s.state(self.share) == "active"]
        return self.dice.choice(inside) if inside else None

    def both_in(self, side: Side) -> bool:
        return side.state(self.share) == "active" == self.owner.state(self.share, side)

    def named(self, name: str) -> Player:
        return next(s for s in self.sides if s.name == name)

    def word(self, by: Side) -> str:
        self.count += 1
        word = f"word-{self.count}-{by.name}"
        for name, words in self.out.items():
            if name != by.name:
                words.add(word)
        return word

    # --- the door, watched

    def hear(
        self, side: Player, sealed: bytes, door: Callable[[bytes], Received | Refusal | None]
    ) -> Received | Refusal | None:
        opened = parcel.unseal(side.keys, sealed)
        if opened is None:
            return door(sealed)
        p = opened[0]
        self._no_leak(side, json.dumps(p["envelopes"]))
        store = side.store
        fresh = [e for e in p["envelopes"] if not log.placed(store, e["id"])]
        waiting = self._waiting(side)
        wanted = set(links.wants(store, self.share))
        was = side.state(self.share, self._at(p["sender"]))
        yes = p.get("accept")
        first_yes = yes is not None and not store.query(
            "SELECT 1 FROM people_members WHERE invite_id = ?", (yes["body"]["invite_id"],)
        )
        first_welcome = "notice" in p and roster.project(store, self.share) is None
        back = [e["id"] for e in fresh if side is self.owner and self._names_one_out(e)]
        removal = [e["id"] for e in fresh if side is self.owner and self._puts_one_out(e)]
        told = int(p["have"].get(side.fp, (0, ""))[0])
        gap = log.head(store, self.share, side.fp).top + 1
        lost = [e["id"] for e in fresh if e["author_fp"] == side.fp and e["seq"] > max(told, gap)]
        strange = self._of_strangers(side)
        try:
            got, both = self._through(door, side, sealed)
        except Crash:
            self.met[CRASHED] += 1
            raise
        except Exception as e:
            raise Broken(DOOR, f"{side.name}: {type(e).__name__}: {e}") from e
        self.asked[self._at(p["sender"]).name] |= {w[0] for w in p["want"]}
        if not isinstance(got, Received):
            self.met[REFUSED] += 1
            return got
        self.met[REFUSED] += len(got.refused)
        self.met[ONE_NUMBER] += "ids" in p
        self.met[WELCOME_BACK] += any(log.placed(store, i) for i in back)
        self.met[REMOVAL_BACK] += any(log.placed(store, i) for i in removal)
        self.met[GAP_CLOSED] += any(log.placed(store, i) for i in lost)
        self.met[NOT_KNOWN_YET] += len(strange - self._waiting(side))
        self.met[TWO_WAYS] += both and bool(got.placed or got.grew or first_welcome)
        self.met[TWO_WAYS_YES] += both and first_yes
        self.met[TWO_WAYS_WELCOME] += both and first_welcome
        self.met[FILLED] += len(waiting - self._waiting(side))
        for sha in (wanted & self.asked[side.name]) - set(links.wants(store, self.share)):
            self.met[FILE_GOT] += blobs.kept(side.daemon.files, side.space(self.share), sha) is not None
        for name in [n for n in self.away if self.both_in(self.named(n))]:
            self.away.remove(name)
            self.met[CAME_BACK] += 1
        taken = (was if side is self.owner else side.state(self.share)) == "active"
        if taken and not any(r["error"] == "unknown_member" for r in got.refused):
            self._nothing_dropped(side, p)
        self._honest(side)
        if side is self.owner:
            self._one_verdict(waiting | {e["id"] for e in fresh})
        for person in Counter(c["args"]["fp"] for c in side.cards()).values():
            if person > 1:
                raise Broken(ONE_CARD, f"{person} cards for one person")
        return got

    def _through(
        self, door: Callable[[bytes], Received | Refusal | None], side: Side, sealed: bytes
    ) -> tuple[Received | Refusal | None, bool]:
        """The parcel through the door, and whether it came by two ways at once."""
        if self.fuse or self.ways.random() >= TWICE:
            return door(sealed), False
        turns = Turns(self.ways)
        with taking_turns(side, turns, self.door):
            got = turns.run(lambda: door(sealed), lambda: door(sealed))
        taken = [g for g in got if isinstance(g, Received)]
        if len(taken) < 2:
            return next(g for g in got if not isinstance(g, Received)), turns.overlapped
        return max(taken, key=lambda g: (g.placed, g.grew, g.files)), turns.overlapped

    def _at(self, fp: str) -> Player:
        return next(s for s in self.sides if s.fp == fp)

    def _waiting(self, side: Side) -> set[str]:
        rows = side.store.query("SELECT envelope_id FROM people_log WHERE turn IS NULL")
        return {str(r["envelope_id"]) for r in rows}

    def _of_strangers(self, side: Side) -> set[str]:
        """What waits here for the welcome that names whose record it changes."""
        rows = side.store.query("SELECT envelope_id FROM people_log WHERE turn IS NULL AND item IS NOT NULL")
        return {str(r["envelope_id"]) for r in rows}

    def _puts_one_out(self, e: Envelope) -> bool:
        """Whether it is a removal the owner forgot, of someone they count in or have not heard of."""
        if e["type"] != "remove" or "body" not in e:
            return False
        return roster.my_state(self.owner.store, self.share, str(e["body"]["fp"])) in ("active", None)

    def _names_one_out(self, e: Envelope) -> bool:
        """Whether it is a welcome the owner forgot, with someone in it who was removed since."""
        if e["type"] != "welcome" or "body" not in e:
            return False
        found: Any = e["body"]["members"]
        return any(
            m["state"] == "active" and roster.my_state(self.owner.store, self.share, m["fp"]) in roster.GONE
            for m in found
        )

    def _nothing_dropped(self, side: Side, p: Parcel) -> None:
        """Order does not matter: what came ahead of a missing one is there as soon as that one came. A parcel
        with words of someone this side does not know yet, or about their records, is left out: those are not
        placed, but asked for again."""
        came = self.came[side.name]
        authors = {e["author_fp"] for e in p["envelopes"]} - {side.fp}
        for e in p["envelopes"]:
            of = e.get("body", {}).get("of", e["author_fp"])
            if e["author_fp"] in authors and roster.member(side.store, self.share, str(of)):
                came[e["author_fp"]][e["seq"]].add(e["id"])
        for author in authors:
            following = came[author].get(log.head(side.store, self.share, author).top + 1, set())
            if any(not log.placed(side.store, i) for i in following):
                raise Broken(EARLY, f"{side.name} was given it, and nothing is missing before it")

    def _one_verdict(self, heard: set[str]) -> None:
        marks = ", ".join("?" * len(heard))
        rows = self.owner.store.query(
            f"SELECT envelope_id, state FROM people_log WHERE turn IS NOT NULL AND envelope_id IN ({marks})",
            tuple(heard),
        )
        refused = {str(r["envelope_id"]) for r in rows if r["state"] == "refused"}
        if refused & self.took:
            raise Broken(ONE_VERDICT, "a backup put back made the owner judge it anew")
        self.took |= {str(r["envelope_id"]) for r in rows} - refused

    def _honest(self, side: Side) -> None:
        """The owner says it of the one whose envelope waits; a member hears everyone's from the owner."""
        rows = side.store.query("SELECT DISTINCT author_fp FROM people_log WHERE turn IS NULL")
        authors, row = {str(r["author_fp"]) for r in rows}, roster.project(side.store, self.share)
        for peer in roster.spoken_to(side.store, row, side.fp) if row is not None and authors else ():
            if side is self.owner and peer not in authors:
                continue
            if sync.standing(side.store, self.share, peer)[0] == "up_to_date":
                raise Broken(HONEST, f"{side.name} says it of {self._at(peer).name}")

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
            if not isinstance(there, Received):
                return
            if self.dice.random() < 0.15:
                self.met[CUT_OFF] += bool(there.placed or there.grew)  # and a is not told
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
            self.made += 1
            for to in self.sides:
                if to is not side:
                    self.mail.append(Bundle(to, side, self.made, raw))

    def fetch(self) -> None:
        """Read some bundle on its way: any one, and perhaps not for the last time."""
        if not self.mail:
            return
        at = self.dice.randrange(len(self.mail))
        gone = self.dice.random() < 0.8
        bundle = self.mail.pop(at) if gone else self.mail[at]
        if self.dice.random() < 0.2:
            self.met[LOST] += gone and self._news(bundle)
            return
        if self.dice.random() < 0.1:
            self.fuse = self.dice.randint(1, 8)
        self._read(bundle)

    def by_mail(self) -> None:
        """Two people who send each other files only: a few bundles, each with something new, read in any
        order, one of them perhaps lost and one read again."""
        by, guest = self.dice.choice(self.writers()), self.member()
        to = guest if by is self.owner else self.owner
        if to is None:
            return
        sent = []
        for _ in range(self.dice.randint(2, 3)):
            by.note(self.share, f"n{self.dice.randint(1, 4)}", self.word(by))
            if raw := by.bundle(to):
                self.made += 1
                sent.append(Bundle(to, by, self.made, raw))
        self.dice.shuffle(sent)
        if sent and self.dice.random() < 0.3:
            self.met[LOST] += self._news(sent.pop())
        if sent and self.dice.random() < 0.3:
            sent.append(sent[0])
        for bundle in sent:
            self._read(bundle)

    def _read(self, bundle: Bundle) -> None:
        to = bundle.to
        try:
            got = [g for g in to.reads(bundle.raw) if isinstance(g, Received)]
        except Crash:
            return
        finally:
            self.fuse = 0
        if not got:
            return  # nothing in it was for them
        read, known = self.read[to.name], any(g.skipped for g in got)
        if bundle.n in read:
            self.met[READ_TWICE] += known
        else:
            self.met[READ_LATE] += known
            later = any(n > bundle.n and by == bundle.by.name for n, by in read.items())
            self.met[OUT_OF_ORDER] += later and any(g.placed for g in got)
        read[bundle.n] = bundle.by.name

    def _news(self, bundle: Bundle) -> bool:
        """Whether it holds something its reader does not have."""
        keys, store = bundle.to.keys, bundle.to.store
        opened = [parcel.unseal(keys, sealed) for sealed in parcel.unbundle(bundle.raw)]
        return any(not log.placed(store, e["id"]) for o in opened if o is not None for e in o[0]["envelopes"])

    def back_up(self) -> None:
        self._keep(self.dice.choice(self.sides))

    def _keep(self, side: Side) -> None:
        side.back_up()
        self.backed_up.add(side.name)

    def restore(self) -> None:
        if self.backed_up and self.dice.random() >= 0.5:
            self._put_back(self.named(self.dice.choice(sorted(self.backed_up))))

    def _put_back(self, side: Side) -> None:
        had = log.heads(side.store, self.share)
        side.put_back()
        self.met[RESTORED] += log.heads(side.store, self.share) != had  # it lost something it had
        self.read[side.name].clear()
        self.asked[side.name].clear()
        self.came[side.name].clear()
        self.away = {n for n in self.away if not self.both_in(self.named(n))}
        if side is self.owner:
            self.out.clear()  # it no longer knows whom it removed

    def owner_forgets(self) -> None:
        """The owner is put back from a backup made just before something the others heard of: they removed
        someone; or they let someone in, and then somebody is removed before anyone brings the welcome back;
        or, while there is somebody they never heard of, they let that one in and another changed their
        words."""
        inside = [s for s in self.others if self.both_in(s)]
        ways = [self._forgets_a_removal] if len(inside) > 1 else []
        if inside and len(inside) < len(self.others):
            ways.append(self._forgets_a_welcome)
        if inside and any(self.owner.state(self.share, s) is None for s in self.others):
            ways = [self._forgets_whose_it_is]
        if ways:
            self._keep(self.owner)
            self.dice.choice(ways)(inside)

    def _forgets_a_removal(self, inside: list[Player]) -> None:
        gone, hears = self.dice.sample(inside, 2)
        self.put_out(gone)
        exchange(hears, self.owner, self.share)
        self._put_back(self.owner)

    def _let_one_in(self) -> None:
        self.come()
        self._everyone_talks()
        self.let_in()
        self._everyone_talks()

    def _forgets_a_welcome(self, inside: list[Player]) -> None:
        self._let_one_in()
        self._put_back(self.owner)
        out = [s for s in inside if self.owner.state(self.share, s) == "active"]
        if out:
            self.put_out(self.dice.choice(out))

    def _forgets_whose_it_is(self, inside: list[Player]) -> None:
        new = next(s for s in self.others if self.owner.state(self.share, s) is None)
        if new.state(self.share) is None:
            say_yes(self.owner, new, self.share, self.role(new))
        self._everyone_talks()
        self.let_in()
        self._everyone_talks()
        by = [s for s in self.writers() if s in inside]
        if new in self.writers() and by:
            side, title = self.dice.choice(by), self.word(new)
            body = {"title": title, "starts_at": DAY, "status": "planned", "key": "new"}
            new.put(self.share, "event", body)
            settle(self.share, self.owner, *self.others, rounds=2)
            for r in [r for r in side.records(self.share, "event") if r["body"]["title"] == title]:
                side.put(self.share, "event", {**r["body"], "title": self.word(side), "key": r["key"]})
            self._everyone_talks()
        self._put_back(self.owner)
        for n in range(1, 5):  # numbers used again: what is past them comes before the welcome
            self.owner.note(self.share, f"n{n}", self.word(self.owner))

    def author_forgets(self) -> None:
        """Someone writes twice, the first bundle is lost and the second read, and their computer is put back
        from a backup made before both: nobody has the first any more."""
        by, guest = self.dice.choice(self.writers()), self.member()
        to = guest if by is self.owner else self.owner
        if to is None:
            return
        self._keep(by)
        for n in range(2):
            by.note(self.share, f"n{self.dice.randint(1, 4)}", self.word(by))
            if raw := by.bundle(to):
                self.made += 1
                bundle = Bundle(to, by, self.made, raw)
                if n:
                    self._read(bundle)
                else:
                    self.met[LOST] += self._news(bundle)
        self._put_back(by)

    def go(self) -> None:
        side = self.member()
        if side is None or self.dice.random() < 0.5:
            return
        if self.dice.random() < 0.5:
            members.leave(side.store, side.keys, self.share)
            self.away.add(side.name)
        elif self.owner.state(self.share, side) == "active":
            self.put_out(side)

    def put_out(self, side: Side) -> None:
        members.remove_member(self.owner.store, self.owner.keys, self.share, side.fp)
        self.out.setdefault(side.name, set())
        self.away.add(side.name)
        self.met[REMOVED] += 1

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

    # --- the story

    def menu(self) -> list[Callable[[], None]]:
        return (
            [self.write] * 8
            + [self.revise] * 5
            + [self.remove] * 2
            + [self.add_file] * 2
            + [self.talk] * 14
            + [self.post] * 3
            + [self.fetch] * 5
            + [self.by_mail, self.owner_forgets, self.author_forgets]
            + [self.from_a_site, self.drop_file, self.back_up, self.restore, self.go, self.come, self.let_in]
        )

    def begin(self) -> None:
        for side in self.others[: self.dice.randint(1, len(self.others))]:
            join(self.owner, side, self.share, self.role(side))

    def play(self, acts: int = ACTS) -> None:
        menu = self.menu()
        for _ in range(acts):
            act = self.dice.choice(menu)
            self.told.append(act.__name__)
            act()
            for name in self.out:
                self.stays_out(name)

    def stays_out(self, name: str) -> None:
        """Nobody who was removed is in again by themselves, or has anything written after it."""
        side = self.named(name)
        if self.owner.state(self.share, side) == "active":
            raise Broken(STAYS_OUT, name)
        if self.out[name]:
            word = max(self.out[name], key=lambda w: int(w.split("-")[1]))
            if side.store.query("SELECT 1 FROM records WHERE body LIKE ?", (f"%{word}%",)):
                raise Broken(NO_LEAK, f"{name} has {word}")

    def _no_leak(self, side: Side, said: str) -> None:
        """Nor is any of it in what comes to them, whether or not their own Athena would keep it."""
        for word in self.out.get(side.name, ()):
            if f'{word}"' in said:
                raise Broken(NO_LEAK, f"{word} was sent to {side.name}")

    def story(self) -> None:
        """All of it: people join, everything goes wrong, then the network works and the rules must hold."""
        try:
            self.begin()
            self.play()
            self.dice.choice((self.owner_forgets, self.author_forgets))()  # and nothing after it mends it
            self.who_is_in()
            self.everyone_in()
            self.check()
        except Broken as e:
            raise Broken(e.rule, f"{e.words}; after {len(self.told)} acts, the last {self.told[-5:]}") from e

    # --- the end

    def who_is_in(self) -> None:
        """The network works now: everyone who is in agrees with the owner on who else is, and whoever is out
        knows it. Whoever waits for the owner's card is neither in nor out yet, and the others hear of them
        when it is signed. Not looked at: someone who goes by a word of the owner's with a later number than
        the one that they are out, which an owner put back from a backup can cause (open)."""
        for _ in range(2):
            self._everyone_talks()
        for side in self.others:
            mine, said = (roster.member(s.store, self.share, side.fp) for s in (side, self.owner))
            if mine is None or said is None or mine["rank"] > said["rank"]:
                continue
            if mine["state"] == "active" and said["state"] in roster.GONE:
                raise Broken(SAME_PEOPLE, f"{side.name} is out at the owner, and was not told")
        for side in [s for s in self.others if self.both_in(s)]:
            for other in self.others:
                here, there = side.state(self.share, other), self.owner.state(self.share, other)
                if there != "pending" and (here == "active") != (there == "active"):
                    raise Broken(SAME_PEOPLE, f"{other.name} is {here} at {side.name}, {there} at the owner")

    def everyone_in(self) -> None:
        for _ in range(12):
            self._everyone_talks()
            self.come()
            self.let_in()
        out = [s.name for s in self.others if not self.both_in(s)]
        if out:
            raise Broken(EVERYONE_IN, ", ".join(out))

    def _everyone_talks(self) -> None:
        for side in self.others:
            if side.store.query("SELECT 1 FROM people_projects UNION SELECT 1 FROM people_links"):
                exchange(side, self.owner, self.share)

    def check(self) -> None:
        settle(self.share, self.owner, *self.others, rounds=4)

        def held(side: Side) -> dict[str, Any]:
            return {k: v for k, v in side.holds(self.share).items() if SECRET not in v}

        ours, heads = held(self.owner), log.heads(self.owner.store, self.share)
        for side in self.others:
            theirs = held(side)
            odd = {k: (theirs.get(k), ours.get(k)) for k in theirs | ours if theirs.get(k) != ours.get(k)}
            if odd:
                raise Broken(SAME, f"{side.name}: {odd}")
        for side in self.sides:
            store = side.store
            if store.query("SELECT 1 FROM people_log WHERE turn IS NULL"):
                raise Broken(NOTHING_WAITS, f"{side.name} holds an envelope for one that never came")
            for sha in links.wants(store, self.share):  # bytes nobody has: lost with a restored disk
                if any(blobs.kept(s.daemon.files, s.space(self.share), sha) for s in self.sides):
                    raise Broken(NOTHING_WAITS, f"{side.name} waits for bytes that are there")
            if store.query("SELECT 1 FROM people_owed"):
                raise Broken(NOTHING_WAITS, f"{side.name} still owes an envelope")
            if store.query("SELECT 1 FROM people_log WHERE envelope LIKE ?", (f"%{SECRET}%",)):
                raise Broken(STAYS_HOME, side.name)
            if log.heads(store, self.share) != heads:
                raise Broken(SAME_LOG, side.name)
            row = roster.project(store, self.share)
            assert row is not None
            for peer in roster.spoken_to(store, row, side.fp):
                if (state := sync.standing(store, self.share, peer)[0]) != "up_to_date":
                    raise Broken(UP_TO_DATE, f"{side.name}: {state}")

"""Two or three computers of one person with one project on all of them, played by dice (ADR 0206): the
worlds of ``test_both_simulator`` and the bugs of ``test_both_planted``.

Everything but the wire is the real one: ``Both`` with its passes, ``Versions`` with its rows, the store. The
wire hands a call straight to the other computer, and loses it on the way there or back when the dice say so.
The project holds two small kinds of its own, so a story is about the versions, not about what a goal is."""

from __future__ import annotations

import json
import random
import sqlite3
from collections import Counter, defaultdict
from collections.abc import Iterable
from types import SimpleNamespace
from typing import Any

from athena.app import Daemon
from athena.both import sync
from athena.both.parts import Body, Charge, Part
from athena.both.versions import Versions, covers, sha_of
from athena.peer.client import CallResult
from athena.peer.listener import PeerRequest
from orders_kit import Broken

SPACE = "spc_0123456789ab"
ACTS = 160

SAME = "every copy ends the same"
SAME_VERSIONS = "every copy holds the same versions"
IN_STEP = "each says that it is in step"
LATER = "the later change stands"
NOT_LOST = "what gave way unseen is kept, on every computer that met it"
STAYS = "what one computer let go of alone stays on the others"
QUIET = "copies that are the same send each other nothing more"
ONE_CHARGE = "one computer is in charge"

SITUATIONS = (
    "changed on two at once",
    "removed there, changed here",
    "put back from a backup",
    "a clock that is behind",
    "a clock that was set",
    "taken over on two at once",
    "let go of alone",
)


class Notes(Part):
    """Things that are changed and removed."""

    kind = "note"
    keeps = True

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        for r in daemon.store.query("SELECT key, text FROM t_notes ORDER BY key"):
            yield r["key"], {"text": r["text"]}

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        daemon.store.run("INSERT OR REPLACE INTO t_notes(key, text) VALUES (?,?)", (key, body["text"]))

    def drop(self, daemon: Daemon, space_id: str, key: str) -> None:
        daemon.store.run("DELETE FROM t_notes WHERE key = ?", (key,))

    def let_go(self, daemon: Daemon, space_id: str, keys: Iterable[str]) -> Any:
        swept = {r["key"] for r in daemon.store.query("SELECT key FROM t_swept")}
        return iter([k for k in keys if k in swept])


class Lines(Part):
    """Things that are written once."""

    kind = "line"
    once = True

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        for r in daemon.store.query(
            "SELECT key, text FROM t_lines l WHERE NOT EXISTS (SELECT 1 FROM both_items i"
            " WHERE i.space_id = ? AND i.kind = 'line' AND i.key = l.key) ORDER BY rowid",
            (space_id,),
        ):
            yield r["key"], {"text": r["text"]}

    def read(self, daemon: Daemon, space_id: str, key: str) -> Body | None:
        rows = daemon.store.query("SELECT text FROM t_lines WHERE key = ?", (key,))
        return {"text": rows[0]["text"]} if rows else None

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        daemon.store.run("INSERT OR IGNORE INTO t_lines(key, text) VALUES (?,?)", (key, body["text"]))


class Computer:
    """One of them. `world` is where its calls go."""

    def __init__(self, world: World, name: str, skew: int) -> None:
        self.world, self.name, self.skew = world, name, skew
        self.daemon = Daemon.open(None)
        for made in ("t_notes(key TEXT PRIMARY KEY, text TEXT)", "t_lines(key TEXT PRIMARY KEY, text TEXT)"):
            self.daemon.store.run(f"CREATE TABLE {made}")
        self.daemon.store.run("CREATE TABLE t_swept(key TEXT PRIMARY KEY)")
        self.backup: sqlite3.Connection | None = None
        self.met: dict[str, set[str]] = defaultdict(set)  # by key: every text seen there
        self.met_then: dict[str, set[str]] = {}
        self.start()

    def start(self) -> None:
        """The process begins (again): only what is written down is left."""
        self.both = sync.Both()
        own = SimpleNamespace(identity=SimpleNamespace(device_id=self.name, name=self.name))
        rows = [SimpleNamespace(peer_id=n, name=n, kind="pc", grants=["memory"]) for n in self.world.names]
        registry = SimpleNamespace(rows=lambda: [r for r in rows if r.peer_id != self.name])
        self.both._daemon = self.daemon
        self.both._host = SimpleNamespace(identity=own, registry=registry)  # type: ignore[assignment]
        self.both._versions = Versions(self.daemon, self.name, lambda: self.world.clock + self.skew)
        self.both._versions.parts = {p.kind: p for p in (Charge(), Notes(), Lines())}
        self.both._call = self._call  # type: ignore[method-assign]
        self.daemon.both = self.both

    def _call(self, device: str, method: str, path: str, body: dict[str, Any] | None = None) -> CallResult:
        return self.world.carry(self, device, method, path, body)

    def answer(self, method: str, path: str, body: dict[str, Any], who: str) -> CallResult:
        found = next(r for r in self.both.peer_routes() if (r.method, r.path) == (method, path))
        asking: Any = SimpleNamespace(peer_id=who, name=who)
        got: Any = found.fn(PeerRequest(method, path, body=json.loads(json.dumps(body)), peer=asking))
        return CallResult(got[0], json.loads(json.dumps(got[1])))

    def on(self, others: Iterable[str], charge: str) -> None:
        if not self.daemon.spaces.exists(SPACE):
            self.daemon.spaces.receive(SPACE, "P", "", open_ended=False)
        db = self.daemon.store
        db.run("INSERT INTO both_projects(space_id, charge, created) VALUES (?,?,'')", (SPACE, charge))
        for other in others:
            db.run(
                "INSERT INTO both_devices(space_id, device, state) VALUES (?,?,'catching_up')", (SPACE, other)
            )

    def notes(self) -> dict[str, str]:
        return {r["key"]: r["text"] for r in self.daemon.store.query("SELECT key, text FROM t_notes")}

    def lines(self) -> dict[str, str]:
        return {r["key"]: r["text"] for r in self.daemon.store.query("SELECT key, text FROM t_lines")}

    def kept(self) -> set[str]:
        rows = self.daemon.store.query("SELECT body FROM both_kept WHERE kind = 'note'")
        return {json.loads(r["body"])["text"] for r in rows}

    def item(self, key: str) -> Any:
        rows = self.daemon.store.query("SELECT * FROM both_items WHERE kind = 'note' AND key = ?", (key,))
        return rows[0] if rows else None

    def versioned(self, key: str) -> bool:
        """Whether what is here is what its version says."""
        row, text = self.item(key), self.notes().get(key)
        return bool(row["sha"] == (sha_of({"text": text}) if text is not None else ""))

    def charged(self, names: list[str]) -> str:
        """The computer in charge when the others have not heard of it yet."""
        rows = self.daemon.store.query("SELECT * FROM both_items WHERE kind = 'charge'")
        return str(rows[0]["device"]) if rows and len(json.loads(rows[0]["seen"])) < len(names) else ""

    def save(self) -> None:
        self.backup = sqlite3.connect(":memory:")
        self.daemon.store._db.backup(self.backup)
        self.met_then = {k: set(v) for k, v in self.met.items()}

    def put_back(self) -> bool:
        if self.backup is None:
            return False
        self.backup.backup(self.daemon.store._db)
        self.met = defaultdict(set, {k: set(v) for k, v in self.met_then.items()})
        self.start()
        return True


class World:
    def __init__(self, seed: int) -> None:
        self.dice = random.Random(seed)
        self.clock = 1_800_000_000_000
        self.loss = 0.0
        self.met: Counter[str] = Counter()
        self.calls = 0
        self.names = ["archer", "bee", "cee"][: 3 if self.dice.random() < 0.3 else 2]
        skews = [0, self.dice.choice([0, 0, -90_000, 40_000]), 0]
        self.computers = {n: Computer(self, n, s) for n, s in zip(self.names, skews, strict=False)}
        for name, one in self.computers.items():
            one.on([n for n in self.names if n != name], self.names[0])
        if any(skews):
            self.met["a clock that is behind"] += 1
        self.n = 0
        self.swept: list[tuple[str, str]] = []
        self.backups = False
        self.restored: set[str] = set()

    # --- the wire -------------------------------------------------------------------------------------

    def carry(
        self, who: Computer, device: str, method: str, path: str, body: dict[str, Any] | None
    ) -> CallResult:
        self.calls += 1
        if self.dice.random() < self.loss:
            return CallResult(0, {}, "TimeoutError")
        got = self.computers[device].answer(method, path, body or {}, who.name)
        if self.dice.random() < self.loss:  # it was heard, and the answer was not
            return CallResult(0, {}, "TimeoutError")
        return got

    # --- a story --------------------------------------------------------------------------------------

    def act(self) -> None:
        self.clock += self.dice.choice([0, 1, 40, 3000, 60_000])
        one = self.computers[self.dice.choice(self.names)]
        kind = self.dice.choices(
            ["write", "remove", "line", "pull", "scan", "stop", "save", "back", "charge", "sweep", "clock"],
            [30, 8, 8, 34, 8, 3, 2, 2, 3, 2, 2],
        )[0]
        key = f"n{self.dice.randrange(6)}"
        self.n += 1
        store = one.daemon.store
        if kind == "write":
            text = f"{one.name} {self.n}"
            store.run("INSERT OR REPLACE INTO t_notes(key, text) VALUES (?,?)", (key, text))
            one.met[key].add(text)
        elif kind == "remove":
            store.run("DELETE FROM t_notes WHERE key = ?", (key,))
        elif kind == "line":
            store.run(
                "INSERT INTO t_lines(key, text) VALUES (?,?)", (f"{one.name}{self.n}", f"said {self.n}")
            )
        elif kind == "scan":
            one.both._scan_all()
        elif kind == "stop":
            one.start()
        elif kind == "save":
            one.save()
        elif kind == "back" and one.put_back():
            self.backups = True
            self.restored.add(one.name)
            self.met["put back from a backup"] += 1
        elif kind == "charge":
            if any(c.charged(self.names) == c.name for c in self.computers.values() if c is not one):
                self.met["taken over on two at once"] += 1
            one.both.take_charge(SPACE)
        elif kind == "clock":
            one.skew += self.dice.choice([-120_000, 60_000])
            self.met["a clock that was set"] += 1
        elif kind == "sweep":
            self.sweep(one)
        else:
            other = self.dice.choice([n for n in self.names if n != one.name])
            self.meet(one, self.computers[other])

    def sweep(self, one: Computer) -> None:
        """An old thing goes from one computer by that computer's own setting, once all have it."""
        old = [k for k in one.notes() if k.startswith("old")]
        if not old:
            one.daemon.store.run(
                "INSERT INTO t_notes(key, text) VALUES (?,?)", (f"old{self.n}", f"old {self.n}")
            )
            return
        key = old[0]
        if all(key in c.notes() and c.item(key) is not None for c in self.computers.values()):
            one.daemon.store.run("INSERT OR IGNORE INTO t_swept(key) VALUES (?)", (key,))
            one.daemon.store.run("DELETE FROM t_notes WHERE key = ?", (key,))
            self.swept.append((key, one.name))
            self.met["let go of alone"] += 1

    def meet(self, here: Computer, there: Computer) -> None:
        """One pass, and what it made of the things that were changed on both."""
        wrote = {**there.notes()}, {**here.notes()}  # as the persons left them, before anyone gave versions
        apart = self.watch(here, there)
        here.both.pull(SPACE, there.name)
        after = here.notes()
        # with two put back, what was kept and who saw what may be forgotten on both sides: not promised
        for key, text in wrote[1].items() if len(self.restored) < 2 else ():
            if after.get(key) != text and text not in there.met[key] | here.kept():
                raise Broken(NOT_LOST, f"{key}: {text!r}, which {there.name} never saw")
        for key in {f"n{i}" for i in range(6)}:
            mine, theirs = here.item(key), there.item(key)
            if mine and theirs and covers(json.loads(mine["seen"]), json.loads(theirs["seen"])):
                here.met[key] |= there.met[key]
        for key, (a, b) in apart.items():
            now = here.item(key)
            if any(json.loads(now["seen"]).get(d, 0) < s for d, s in json.loads(b["seen"]).items()):
                continue  # the wire was lost before it
            there_later = (b["stamp"], b["device"]) > (a["stamp"], a["device"])
            stands, gives = (wrote[0], wrote[1]) if there_later else (wrote[1], wrote[0])
            if here.notes().get(key) != stands.get(key):
                raise Broken(LATER, f"{key}: {here.notes().get(key)!r}, not {stands.get(key)!r}")
            gave = gives.get(key)
            if gave is not None and gave != stands.get(key) and gave not in here.kept():
                raise Broken(NOT_LOST, f"{key}: {gave!r}")

    def watch(self, here: Computer, there: Computer) -> dict[str, tuple[Any, Any]]:
        """The things that were changed on both since they last met. The other one gives its versions as it
        would when it is asked; this one is left as it is, which its pass has to see to itself."""
        out: dict[str, tuple[Any, Any]] = {}
        assert there.both._versions is not None and here.both._versions is not None
        there.both._versions.scan(SPACE)
        if self.dice.random() < 0.5:
            here.both._versions.scan(SPACE)
        for key in {f"n{i}" for i in range(6)}:
            a, b = here.item(key), there.item(key)
            if a is None or b is None:
                continue
            sa, sb = json.loads(a["seen"]), json.loads(b["seen"])
            if any(sb.get(d, 0) < s for d, s in sa.items()) and any(sa.get(d, 0) < s for d, s in sb.items()):
                if here.versioned(key):  # else its pass gives it a version, which nobody can say beforehand
                    out[key] = (a, b)
                self.met["changed on two at once"] += 1
                if a["gone"] != b["gone"]:
                    self.met["removed there, changed here"] += 1
        return out

    def settle(self) -> None:
        """The wire works, and everyone looks at everyone until nothing moves."""
        self.loss = 0.0
        for _ in range(12):
            self.clock += 1000
            for one in self.computers.values():
                for other in self.names:
                    if other != one.name:
                        one.both.pull(SPACE, other)
            if len({c.both._versions.digest(SPACE) for c in self.computers.values()}) == 1:  # type: ignore[union-attr]
                break

    def story(self, acts: int = ACTS) -> None:
        for n in range(acts):
            self.loss = 0.25 if n % 40 < 25 else 0.0
            self.act()
        self.settle()
        self.check()

    # --- the rules ------------------------------------------------------------------------------------

    def check(self) -> None:
        all_ = list(self.computers.values())
        first = all_[0]
        alone = {key for key, _ in self.swept}
        for key, name in self.swept if not self.backups else ():
            for one in all_:
                if (key in one.notes()) != (one.name != name):
                    raise Broken(STAYS, f"{key}, let go of by {name}: {one.name}")

        def notes(one: Computer) -> dict[str, str]:
            return {k: v for k, v in one.notes().items() if k not in alone}

        for one in all_[1:]:
            if notes(one) != notes(first) or one.lines() != first.lines():
                raise Broken(SAME, f"{first.name} {notes(first)} / {one.name} {notes(one)}")
            if one.both._versions.digest(SPACE) != first.both._versions.digest(SPACE):  # type: ignore[union-attr]
                raise Broken(SAME_VERSIONS, one.name)
        if len({c.both.charge_of(SPACE) for c in all_}) != 1:
            raise Broken(ONE_CHARGE, str([c.both.charge_of(SPACE) for c in all_]))
        for one in all_:
            for other in self.names:
                if other != one.name:
                    one.both.pull(SPACE, other)
            stands = {d["state"] for d in one.both.view(SPACE)["devices"]}
            if stands != {"in_step"}:
                raise Broken(IN_STEP, f"{one.name} says {stands}")
        self.calls = 0
        for one in all_:
            one.both._scan_all()
        if self.calls:
            raise Broken(QUIET, f"{self.calls} calls")

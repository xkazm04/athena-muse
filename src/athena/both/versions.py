"""Which version of each thing stands (ADR 0206).

Every thing in a project has one row: when it was last changed and on which computer (`stamp`, `device`), and
what of each computer's changes that version has seen (`seen`: device -> stamp). Nothing that writes to a
project knows of this: `scan` compares what is here with the digest of what was here, and what differs is a
change of this computer's.

**What stands.** A version that has seen the other one replaces it. Of two that have not seen each other the
later one stands, by its stamp and then by the computer's id, the same on every computer, and the earlier is
kept to read (`both_kept`). A stamp is the clock's milliseconds, but always later than any this computer has
seen, so a change made after reading another one is later than it whatever the clocks say.

**After a backup.** A computer put back from one has forgotten changes of its own that the others have. So
a version also names the one it took the place of (`was`, its stamp), the last one that another computer has
read: one that says it has seen what is here, and took the place of something earlier, has not, and the
two are treated as changed at once.

**What to send.** Each row has a place in this computer's own order (`seq`), new with every change to it.
Another computer remembers how far it read. Places are the clock's milliseconds too, so that a computer put
back from a backup gives none a second time. `digest` says in one word whether two copies hold the same
versions."""

from __future__ import annotations

import hashlib
import json
import logging
import sqlite3
import time
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from typing import TYPE_CHECKING, Any

from athena.both.parts import Body, Part, Unfit, parts
from athena.clock import now_iso
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: `gone`: here; removed, and to be removed elsewhere; let go of by this computer alone; never here, and known
#: only from a computer that had let go of it: whoever still has it may bring it.
HERE, GONE, LET_GO, MISSED = 0, 1, 2, 3
#: A stamp further ahead than this is a clock that is wrong, not a change.
AHEAD_MS = 24 * 3600 * 1000
#: One page of things: how many, and about how many bytes.
PAGE, PAGE_BYTES = 400, 2 * 1024 * 1024
KEPT_MAX = 500  # versions that gave way, a project


class WrongClock(Exception):
    pass


@dataclass(frozen=True)
class Item:
    kind: str
    key: str
    stamp: int
    device: str
    seen: dict[str, int]
    was: int  # the stamp of the version it took the place of; 0 for a first one
    gone: bool
    body: Body | None = field(
        default=None, compare=False
    )  # with neither, the computer does not have it any more

    def wire(self) -> dict[str, Any]:
        out: dict[str, Any] = {
            "kind": self.kind,
            "key": self.key,
            "stamp": self.stamp,
            "device": self.device,
            "seen": self.seen,
            "was": self.was,
        }
        if self.gone:
            return {**out, "gone": True}
        return {**out, "body": self.body} if self.body is not None else {**out, "without": True}


def item_of(raw: Any) -> Item:
    """One thing as another computer sent it. ValueError when it is none."""
    if not isinstance(raw, dict):
        raise ValueError("not a thing")
    kind, key, stamp, device, seen = (raw.get(k) for k in ("kind", "key", "stamp", "device", "seen"))
    if not (isinstance(kind, str) and isinstance(key, str) and len(key) <= 2000):
        raise ValueError("it has no name")
    if type(stamp) is not int or stamp < 1 or not isinstance(device, str) or not device:
        raise ValueError("it has no version")
    if not isinstance(seen, dict) or not all(isinstance(d, str) and type(s) is int for d, s in seen.items()):
        raise ValueError("it does not say what it has seen")
    if seen.get(device, 0) < stamp:
        raise ValueError("it has not seen itself")
    was = raw.get("was")
    if type(was) is not int or not 0 <= was < stamp:
        raise ValueError("it does not say what it took the place of")
    gone, body = raw.get("gone") is True, raw.get("body")
    if raw.get("without") is True:
        gone, body = False, None
    elif not gone and not isinstance(body, dict):
        raise ValueError("it has no body")
    return Item(kind, key, stamp, device, seen, was, gone, None if gone else body)


def sha_of(body: Body) -> str:
    said = json.dumps(body, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(said.encode()).hexdigest()


def covers(a: dict[str, int], b: dict[str, int]) -> bool:
    """Whether `a` has seen all that `b` has."""
    return all(a.get(device, 0) >= stamp for device, stamp in b.items())


def later(item: Item, row: sqlite3.Row) -> bool:
    """Which of two that were changed at once stands."""
    return (item.stamp, item.device) > (row["stamp"], row["device"])


def known(row: sqlite3.Row, item: Item) -> bool:
    """Whether what is here has seen `item`, or is it."""
    seen = json.loads(row["seen"])
    same = (item.stamp, item.device) == (row["stamp"], row["device"])
    return covers(seen, item.seen) and (same or not covers(item.seen, seen))


def follows(item: Item, row: sqlite3.Row) -> bool:
    """Whether `item` was made by somebody who had what is here."""
    seen = json.loads(row["seen"])
    if (item.stamp, item.device) == (row["stamp"], row["device"]):
        return covers(item.seen, seen) and item.seen != seen
    return covers(item.seen, seen) and not covers(seen, item.seen) and item.was >= row["stamp"]


class Versions:
    def __init__(self, daemon: Daemon, me: str, now: Callable[[], int] | None = None) -> None:
        self._daemon, self.me = daemon, me
        self._now = now or (lambda: time.time_ns() // 1_000_000)
        self.parts: dict[str, Part] = {part.kind: part for part in parts()}

    # --- rows -----------------------------------------------------------------------------------------

    def _rows(self, db: sqlite3.Connection, space_id: str, kind: str) -> dict[str, sqlite3.Row]:
        found = db.execute("SELECT * FROM both_items WHERE space_id = ? AND kind = ?", (space_id, kind))
        return {r["key"]: r for r in found}

    def _row(self, db: sqlite3.Connection, space_id: str, kind: str, key: str) -> sqlite3.Row | None:
        row: sqlite3.Row | None = db.execute(
            "SELECT * FROM both_items WHERE space_id = ? AND kind = ? AND key = ?", (space_id, kind, key)
        ).fetchone()
        return row

    def _keep(self, db: sqlite3.Connection, space_id: str, item: Item, sha: str, gone: int) -> None:
        db.execute(
            "INSERT OR REPLACE INTO both_items(space_id, kind, key, stamp, device, seen, was, sha, gone, seq)"
            " VALUES (?,?,?,?,?,?,?,?,?,"
            " (SELECT MAX(COALESCE(MAX(seq), 0) + 1, ?) FROM both_items WHERE space_id = ?))",
            (
                space_id,
                item.kind,
                item.key,
                item.stamp,
                item.device,
                json.dumps(item.seen, sort_keys=True),
                item.was,
                sha,
                gone,
                self._now(),
                space_id,
            ),
        )

    def _latest(self, db: sqlite3.Connection, space_id: str) -> int:
        """The latest stamp this computer has seen in the project."""
        return int(
            db.execute(
                "SELECT COALESCE(MAX(stamp), 0) FROM both_items WHERE space_id = ?", (space_id,)
            ).fetchone()[0]
        )

    def _served(self, db: sqlite3.Connection, space_id: str) -> int:
        """How far in this computer's order any other one said it has read."""
        row = db.execute("SELECT served FROM both_projects WHERE space_id = ?", (space_id,)).fetchone()
        return int(row["served"]) if row is not None else 0

    # --- what changed here ----------------------------------------------------------------------------

    def scan(self, space_id: str, *, yields: bool = False) -> int:
        """Gives a version to all that was changed on this computer since the last scan; how many. `yields`:
        what is here when the project is taken from another computer gives way to what it has there."""
        changed = 0
        with self._daemon.store.tx() as db:
            stamp = (
                1 if yields else max(self._now(), self._latest(db, space_id) + 1)
            )  # one for all that is found together
            for part in self.parts.values():
                known = {} if part.once else self._rows(db, space_id, part.kind)
                here: set[str] = set()
                for key, body in list(part.scan(self._daemon, space_id)):
                    here.add(key)
                    sha, row = sha_of(body), known.get(key)
                    if row is not None and row["sha"] == sha and row["gone"] == HERE:
                        continue
                    self._mine(db, space_id, part.kind, key, stamp, row, sha, HERE)
                    changed += 1
                lost = [k for k, r in known.items() if r["gone"] == HERE and k not in here]
                alone = set(part.let_go(self._daemon, space_id, lost)) if lost else set()
                for key in lost:
                    if key in alone:
                        db.execute(
                            "UPDATE both_items SET gone = ? WHERE space_id = ? AND kind = ? AND key = ?",
                            (LET_GO, space_id, part.kind, key),
                        )
                        continue
                    self._mine(db, space_id, part.kind, key, stamp, known[key], "", GONE)
                    changed += 1
        return changed

    def _mine(
        self,
        db: sqlite3.Connection,
        space_id: str,
        kind: str,
        key: str,
        stamp: int,
        row: sqlite3.Row | None,
        sha: str,
        gone: int,
    ) -> None:
        seen = {**(json.loads(row["seen"]) if row is not None else {}), self.me: stamp}
        was = row["stamp"] if row is not None else 0
        if row is not None and row["device"] == self.me and row["seq"] > self._served(db, space_id):
            was = row["was"]  # nobody else has read the one before
        self._keep(db, space_id, Item(kind, key, stamp, self.me, seen, was, gone == GONE), sha, gone)

    # --- what another computer lacks ------------------------------------------------------------------

    def page(self, space_id: str, since: int) -> dict[str, Any]:
        """What changed here past `since` in this computer's order. `next` is where the next page starts,
        `more` whether there is one, `digest` what this copy holds as a whole."""
        with self._daemon.store.tx() as db:
            self.scan(space_id)
            top = int(
                db.execute(
                    "SELECT COALESCE(MAX(seq), 0) FROM both_items WHERE space_id = ?", (space_id,)
                ).fetchone()[0]
            )
            if since > top:  # this copy was put back from a backup: the reader starts over
                since = 0
            db.execute(  # who asks for what is past it has read all until there
                "UPDATE both_projects SET served = ? WHERE space_id = ? AND served < ?",
                (since, space_id, since),
            )
            rows = db.execute(
                "SELECT * FROM both_items WHERE space_id = ? AND seq > ? ORDER BY seq LIMIT ?",
                (space_id, since, PAGE),
            ).fetchall()
            out: list[dict[str, Any]] = []
            size = 0
            for r in rows:
                if size >= PAGE_BYTES:
                    break
                since = int(r["seq"])
                body = None
                if r["gone"] == HERE:
                    body = self.parts[r["kind"]].read(self._daemon, space_id, r["key"])
                    if body is None:
                        continue
                seen = json.loads(r["seen"])
                item = Item(
                    r["kind"], r["key"], r["stamp"], r["device"], seen, r["was"], r["gone"] == GONE, body
                )
                out.append(item.wire())
                size += len(json.dumps(body)) if body is not None else 0
            return {"items": out, "next": since, "more": since < top, "digest": self.digest(space_id)}

    def digest(self, space_id: str) -> str:
        out = hashlib.sha256()
        for r in self._daemon.store.query(
            "SELECT kind, key, stamp, device, gone FROM both_items WHERE space_id = ? ORDER BY kind, key",
            (space_id,),
        ):
            gone = r["gone"] == GONE  # what one computer let go of alone is still the same project
            out.update(f"{r['kind']}\n{r['key']}\n{r['stamp']}\n{r['device']}\n{gone}\n".encode())
        return out.hexdigest()

    # --- what another computer has --------------------------------------------------------------------

    def wants(self, space_id: str, item: Item) -> bool:
        """Whether `take` would write its body here."""
        with self._daemon.store.tx() as db:
            row = self._row(db, space_id, item.kind, item.key)
            if row is None or self._missed(row, item) or follows(item, row):
                return True
            return not known(row, item) and later(item, row)

    @staticmethod
    def _missed(row: sqlite3.Row, item: Item) -> bool:
        """Whether this is what only a version was known of here."""
        return (
            bool(row["gone"] == MISSED)
            and item.body is not None
            and covers(item.seen, json.loads(row["seen"]))
        )

    def take(self, space_id: str, item: Item) -> bool:
        """Takes one thing as another computer has it; whether that changed what is here. Changes made here
        that have no version yet get one first, so none is written over unseen."""
        part = self.parts.get(item.kind)
        if part is None:
            raise Unfit(f"no {item.kind} is known here")
        if item.stamp > self._now() + AHEAD_MS:
            raise WrongClock
        with self._daemon.store.tx() as db:
            row = self._row(db, space_id, item.kind, item.key)
            now = part.read(self._daemon, space_id, item.key)
            if (sha_of(now) if now is not None else "") != (row["sha"] if row is not None else ""):
                self.scan(space_id)
                row = self._row(db, space_id, item.kind, item.key)
            if item.body is None and not item.gone:
                self._without(db, space_id, item, row)
                return False
            if row is None or self._missed(row, item):
                self._write(db, part, space_id, item)
                return True
            seen: dict[str, int] = json.loads(row["seen"])
            if known(row, item):
                return False
            if follows(item, row):
                self._write(db, part, space_id, item)
                return True
            both = {d: max(seen.get(d, 0), item.seen.get(d, 0)) for d in seen.keys() | item.seen.keys()}
            mine = part.read(self._daemon, space_id, item.key) if row["gone"] == HERE else None
            if later(item, row):
                if mine is not None and mine != item.body:
                    self._aside(db, part, space_id, item.key, mine, row["stamp"], row["device"])
                self._write(
                    db,
                    part,
                    space_id,
                    replace(item, seen=both),
                )
                return True
            if item.body is not None and mine != item.body:
                self._aside(db, part, space_id, item.key, item.body, item.stamp, item.device)
            stands = Item(
                item.kind, item.key, row["stamp"], row["device"], both, row["was"], row["gone"] == GONE
            )
            self._keep(db, space_id, stands, row["sha"], row["gone"])
            return False

    def _without(self, db: sqlite3.Connection, space_id: str, item: Item, row: sqlite3.Row | None) -> None:
        """A version whose words the other computer let go of. Was it a later one, what is here is what there
        is of it."""
        if row is None:
            self._keep(db, space_id, item, "", MISSED)
        elif not covers(seen := json.loads(row["seen"]), item.seen):
            both = {d: max(seen.get(d, 0), item.seen.get(d, 0)) for d in seen.keys() | item.seen.keys()}
            stamp, device = max((item.stamp, item.device), (row["stamp"], row["device"]))
            was = item.was if stamp == item.stamp else row["was"]
            stands = Item(item.kind, item.key, stamp, device, both, was, row["gone"] == GONE)
            self._keep(db, space_id, stands, row["sha"], row["gone"])

    def _write(self, db: sqlite3.Connection, part: Part, space_id: str, item: Item) -> None:
        if item.gone:
            part.drop(self._daemon, space_id, item.key)
            left = part.read(self._daemon, space_id, item.key)
            if left is not None:
                raise Unfit("it could not be removed")
            self._keep(db, space_id, item, "", GONE)
            return
        assert item.body is not None
        try:
            part.write(self._daemon, space_id, item.key, item.body, item.device)
        except (ApiError, KeyError, TypeError, ValueError) as e:
            raise Unfit(f"a {item.kind} could not be written ({type(e).__name__})") from e
        now = part.read(
            self._daemon, space_id, item.key
        )  # what is here by now, so that it is no change of ours
        sha = sha_of(now) if now is not None else ""
        self._keep(db, space_id, item, sha, HERE if now is not None else LET_GO)

    def _aside(
        self, db: sqlite3.Connection, part: Part, space_id: str, key: str, body: Body, stamp: int, device: str
    ) -> None:
        """Keeps a version that gave way. Both computers come to the same row."""
        if not part.keeps:
            return
        name = hashlib.sha256(f"{space_id}\n{part.kind}\n{key}\n{stamp}\n{device}".encode()).hexdigest()[:16]
        db.execute(
            "INSERT OR IGNORE INTO both_kept(id, space_id, kind, key, body, device, at)"
            " VALUES (?,?,?,?,?,?,?)",
            (
                f"kept_{name}",
                space_id,
                part.kind,
                key,
                json.dumps(body, ensure_ascii=False),
                device,
                now_iso(),
            ),
        )
        db.execute(
            "DELETE FROM both_kept WHERE space_id = ? AND id NOT IN"
            " (SELECT id FROM both_kept WHERE space_id = ? ORDER BY at DESC, id LIMIT ?)",
            (space_id, space_id, KEPT_MAX),
        )

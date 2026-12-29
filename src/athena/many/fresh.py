"""What she looks after stays right by itself (ADR 0189): code looks at each folder again when the window is
opened, at most once in some minutes, and asks no model. A project that woke is going on again, one that was
quiet long enough is asleep, and neither asks. A new folder beside the others is offered once."""

from __future__ import annotations

import logging
import sqlite3
import threading
import time
from pathlib import Path
from typing import TYPE_CHECKING, Any

from athena import clock
from athena.contracts import MANY_GOING_DAYS, Many
from athena.many import days, inventory, look, stand

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.many.checklist import Checklist

log = logging.getLogger(__name__)

#: Two looks lie at least so far apart, however often the window is opened.
EVERY_S = 600.0
DAY = 86_400.0

Body = dict[str, Any]


class Fresh:
    def __init__(self, daemon: Daemon, held: Checklist) -> None:
        self._daemon, self._list = daemon, held
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._last: float | None = None
        self._stop = threading.Event()

    def begin(self) -> Many:
        """Looks again behind the answer, unless it was done a moment ago or nothing was signed for."""
        with self._lock:
            busy = self._thread is not None and self._thread.is_alive()
            soon = self._last is not None and time.monotonic() - self._last < EVERY_S
            if not busy and not soon and self._list.round.view() is not None:
                self._last = time.monotonic()
                self._thread = threading.Thread(target=self._work, name="athena-many-fresh", daemon=True)
                self._thread.start()
        return self._list.view()

    def shutdown(self) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(15)

    def _work(self) -> None:
        try:
            self.now()
        except sqlite3.ProgrammingError:  # she was closed meanwhile
            return
        except Exception as e:  # what stood before stands on, and the next look tries again
            log.warning("looking at the projects again broke: %s", type(e).__name__)

    def now(self) -> None:
        now = time.time()
        rows = stand.every(self._daemon)
        todo = {space_id: folder for space_id, folder, _ in rows}
        was = {space_id: body for space_id, _, body in rows}
        until = time.monotonic() + look.LOOK_S
        seen, _ = look.each(todo, lambda s, folder: _seen(folder, was[s], now), until, self._stop)
        for space_id, what in seen.items():
            if what is None:  # it could not be looked at: what stood before stands on
                continue
            worked = what.pop("days", None)
            if worked is not None and days.keep(self._daemon, space_id, worked):
                self._daemon.events.publish({"type": "space_changed", "space_id": space_id})
            names = what.pop("names", None)
            if names is not None:
                inventory.keep(self._daemon, space_id, names)
            drop = tuple(k for k in (*stand.SEEN, "sign") if k not in what)
            if stand.change(self._daemon, space_id, what, ("gone",) if "gone" in what else drop):
                self._daemon.events.publish({"type": "space_changed", "space_id": space_id})
        if not self._stop.is_set():
            self._offer(now, until)

    def _offer(self, now: float, until: float) -> None:
        """New folders beside the others in which something goes on; each is told once."""
        data = self._daemon.data_dir
        hers = data.resolve() if data is not None else None
        mine, found = self._list.mine(), []
        for one in self._list.round.roots():
            root = Path(one["root"])
            known = {*one["known"], *(self._list.known() if self._list.is_root(root) else ())}
            here = {rel: path for path, rel in look.places(root, look.Found(), hers) if rel not in known}
            seen, _ = look.each(
                here, lambda r, p: look.describe(p.resolve(), r, now, mine=mine), until, self._stop
            )
            for rel, got in seen.items():
                if got is not None and "row" in got and got["row"]["group"] == "going":
                    row = got["row"]
                    found.append({"root": str(root), "folder": rel, "name": row["name"], "row": row})
        if found:
            self._list.round.offer(found)


def _seen(folder: Path, was: Body, now: float) -> Body:
    """What code says of a project now, its parts with it."""
    if not folder.is_dir():
        return {"gone": True}
    rows = [
        look.describe(at.resolve(), at.name, now, asked=True)["row"]
        for at in (folder, *map(Path, was.get("parts", [])))
        if at.is_dir()
    ]
    head = rows[0]
    out: Body = {k: head[k] for k in ("line", "made_of", "newest", "versions") if k in head}
    out |= {
        "last": max(r["last"] for r in rows),
        "unsaved": sum(r["unsaved"] for r in rows),
        "listed": sum(r["listed"] for r in rows),
    }
    out["days"] = days.added(r["days"] for r in rows)
    out["group"], out["by"] = group_now(was, max(rows, key=lambda r: str(r["last"])), now)
    out |= days.told(out["days"], now, out["group"])
    out["names"] = inventory.added(r["names"] for r in rows)
    if notes := inventory.notes(out["names"], now, out["group"]):
        out["notes"] = notes
    if "read" in was and _since(out["days"], _at(was["read"])) >= days.MOVED_DAYS:
        out["moved"] = True
    return out


def _since(worked: days.Days, read: float) -> int:
    """On how many days something was done there after the day she read it."""
    return sum(day > days.day_of(read).isoformat() for day in worked)


def _at(iso: str) -> float:
    at = clock.parse_iso(iso)
    return at.timestamp() if at is not None else 0.0


def group_now(was: Body, row: Body, now: float) -> tuple[str, str]:
    """The group by the dates and signs of `row`. What the person said stands until the folder says otherwise:
    until something happens there again, or, of one they called going on, until it was quiet long enough."""
    last = _at(row["last"])
    if was["by"] == "you":
        told = _at(was["said"])
        if was["group"] == "going":
            if now - max(last, told) <= MANY_GOING_DAYS * DAY:
                return "going", "you"
        elif last <= told:
            return str(was["group"]), "you"
    return str(row["group"]), str(row["by"])

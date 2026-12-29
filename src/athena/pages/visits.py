"""When the person was last on a project's page, so that the page can say what is new since then. A visit
lasts while the page is opened again within `AWAY_S`; what counts is where the records stood when the one
before it ended."""

from __future__ import annotations

from typing import TYPE_CHECKING, TypedDict
from weakref import WeakKeyDictionary

from athena import clock
from athena.contracts import OwnSet
from athena.own import past

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.store import Store

#: Opened again within this time it is the same visit: a window that was closed for lunch, a page shown anew.
AWAY_S = 4 * 3600

#: The lines of the visit that lasts, by project: what they pressed and what followed from their words is no
#: news to them when the page is opened again meanwhile. Gone with the app; then it is told once more.
_mine: WeakKeyDictionary[Store, dict[str, set[int]]] = WeakKeyDictionary()


class Gone(TypedDict):
    kind: str
    key: str
    title: str
    day: str


class Since(TypedDict):
    """What the page is told: the day and the place of the last change they had seen, and what went since."""

    day: str
    turn: int
    gone: list[Gone]
    mine: list[int]  # the changes of this visit that are their own


def begin(daemon: Daemon, space_id: str) -> None:
    """The page is opened for the person."""
    now = clock.now()
    at = now.isoformat()
    turn = _turn(daemon, space_id)
    with daemon.store.tx() as db:
        old = daemon.store.query("SELECT * FROM page_visits WHERE space_id = ?", (space_id,))
        if not old:
            db.execute(
                "INSERT INTO page_visits(space_id, seen, turn, before_day, before_turn) VALUES (?,?,?,'',0)",
                (space_id, at, turn),
            )
            return
        [last] = old
        seen = clock.parse_iso(last["seen"])
        if seen is None or (now - seen).total_seconds() >= AWAY_S:
            _mine.get(daemon.store, {}).pop(space_id, None)
            db.execute(
                "UPDATE page_visits SET before_day = ?, before_turn = ? WHERE space_id = ?",
                (past.day_of(last["seen"]), last["turn"], space_id),
            )
        db.execute("UPDATE page_visits SET seen = ?, turn = ? WHERE space_id = ?", (at, turn, space_id))


def seen(daemon: Daemon, space_id: str, line: int = 0) -> None:
    """They pressed or told something, so they are still there and have seen what it did: `line`."""
    if line:
        _mine.setdefault(daemon.store, {}).setdefault(space_id, set()).add(line)
    daemon.store.run(
        "UPDATE page_visits SET seen = ?, turn = ? WHERE space_id = ?",
        (clock.now().isoformat(), _turn(daemon, space_id), space_id),
    )


def since(daemon: Daemon, space_id: str, own: OwnSet) -> Since | None:
    """Where things stood when the visit before this one ended; None on the first."""
    rows = daemon.store.query("SELECT * FROM page_visits WHERE space_id = ?", (space_id,))
    if not rows or not rows[0]["before_day"]:
        return None
    turn = int(rows[0]["before_turn"])
    mine = sorted(_mine.get(daemon.store, {}).get(space_id, ()))
    return {
        "day": rows[0]["before_day"],
        "turn": turn,
        "gone": _gone(daemon, space_id, own, turn),
        "mine": mine,
    }


def _turn(daemon: Daemon, space_id: str) -> int:
    return max((abs(int(r["change"] or 0)) for r in daemon.records.own_rows(space_id)), default=0)


def _gone(daemon: Daemon, space_id: str, own: OwnSet, turn: int) -> list[Gone]:
    """What was there then and was taken out since."""
    titles = {k["key"]: k["title"] for k in own["kinds"]}
    out: list[Gone] = []
    for (kind, key), held in past.read(daemon.records.own_rows(space_id), past.Names(own)).items():
        before = [s for s in held.steps if s.change <= turn]
        if held.now or not held.steps or kind not in titles or not before or before[-1].body.get("gone"):
            continue
        title = str(before[-1].body["fields"].get(titles[kind], ""))
        out.append({"kind": kind, "key": key, "title": title, "day": held.steps[-1].written})
    return out

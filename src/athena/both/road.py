"""The priorities, the goals and the runs of a project made from a folder.

**The order** is a thing of its own: a goal says nothing of its place, so that two computers can each add
one. While goals arrive one by one the list here is not the one that was sent, and it must not be taken for a
change of the person's: `openwork.order_of` says what order stands, and what it does not name comes after it,
by id, the same on every computer.

**A run** is changed by the computer that made it alone. Here one made elsewhere is a row of `both_runs`, to
read; nothing that acts on runs sees it. Which goals such runs hold is `RunTable.held_elsewhere`."""

from __future__ import annotations

import json
import re
import typing
from collections.abc import Iterable
from typing import TYPE_CHECKING, Any, ClassVar

from athena.both.parts import Body, Part, Unfit
from athena.contracts import Goal, Priority, RunStatus
from athena.openwork import store as openwork
from athena.runs.store import Run, RunTable

if TYPE_CHECKING:
    from athena.app import Daemon

ID_MAX = 100
_COMMIT = re.compile(r"[0-9a-f]{40}([0-9a-f]{24})?\Z")
_RUN = re.compile(r"agrun_[0-9a-f]+\Z")
#: What a run says that means something only where it was made: its card, whether its branch can be gone on
#: from, and that its merge is being checked.
_OF_ITS_COMPUTER = ("card", "kept", "merging")


def charged_elsewhere(daemon: Daemon, space_id: str) -> bool:
    """Whether another computer is in charge here, as last heard. `Both.acts` also says no while the others
    were not asked since the start; this is for what looks back, or ahead."""
    charge = daemon.both.charge_of(space_id)
    return (
        charge is not None
        and daemon.peers is not None
        and charge[0] != daemon.peers.identity.identity.device_id
    )


def _text(body: Body, field: str, most: int, *, required: bool = True) -> str:
    value = body.get(field, "")
    if not isinstance(value, str) or len(value) > most or (required and not value):
        raise Unfit(f"its {field} does not read")
    return value


class Began(Part):
    """By which first commit its folder is known."""

    kind = "began"

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        if (commit := openwork.began(daemon, space_id)) is not None:
            yield "", {"commit": commit}

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        if not isinstance(body.get("commit"), str) or not _COMMIT.match(body["commit"]):
            raise Unfit("that is no commit")
        openwork.began_with(daemon, space_id, body["commit"])


class _Listed(Part):
    """One entry of a list of the roadmap."""

    keeps = True
    shelf: ClassVar[openwork.Shelf]
    fields: ClassVar[tuple[str, ...]]

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        for item in openwork.listed(daemon, space_id, self.shelf):
            yield item["id"], {k: item[k] for k in self.fields if k in item}

    def drop(self, daemon: Daemon, space_id: str, key: str) -> None:
        openwork.put_listed(daemon, space_id, self.shelf, key, None)

    def words(self, body: Body) -> tuple[str, str]:
        return str(body.get("title", "")), str(body.get("why") or body.get("done_when") or "")


class Priorities(_Listed):
    kind = "priority"
    shelf = "priorities"
    fields = ("title", "why")

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        made: Priority = {"id": _id(key), "title": _text(body, "title", openwork.TITLE_MAX)}
        if why := _text(body, "why", openwork.TEXT_MAX, required=False):
            made["why"] = why
        openwork.put_listed(daemon, space_id, self.shelf, key, made)


class Goals(_Listed):
    """Without the run a goal goes on from: only the computer that made it has its work."""

    kind = "goal"
    shelf = "goals"
    fields = ("priority", "title", "done_when", "status", "by_her")

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        if body.get("status") not in openwork.STATUSES:
            raise Unfit("a goal does not stand like that")
        made: Goal = {
            "id": _id(key),
            "priority": _text(body, "priority", ID_MAX),
            "title": _text(body, "title", openwork.TITLE_MAX),
            "done_when": _text(body, "done_when", openwork.TEXT_MAX, required=False),
            "status": body["status"],
        }
        if body.get("by_her") is True:  # says whose words they are; it allows nothing
            made["by_her"] = True
        old = next((g for g in openwork.listed(daemon, space_id, self.shelf) if g["id"] == key), None)
        if old is not None and "continues" in old and old["status"] == made["status"]:
            made["continues"] = old["continues"]
        if old is not None and "mends" in old:  # of this computer alone, as the run it names
            made["mends"] = old["mends"]
        openwork.put_listed(daemon, space_id, self.shelf, key, made)


def _id(key: str) -> str:
    if not key or len(key) > ID_MAX:
        raise Unfit("it has no name")
    return key


class Order(Part):
    """The person's order of the priorities, and of the goals."""

    kind = "order"

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        for shelf in openwork.SHELVES:
            if ids := openwork.order(daemon, space_id, shelf, agree=True):
                yield shelf, {"ids": ids}

    def read(self, daemon: Daemon, space_id: str, key: str) -> Body | None:
        ids = openwork.order(daemon, space_id, self._shelf(key))
        return {"ids": ids} if ids else None

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        ids = body.get("ids")
        if not isinstance(ids, list) or not ids or not all(isinstance(i, str) for i in ids):
            raise Unfit("that is no order")
        openwork.agree_order(daemon, space_id, self._shelf(key), list(dict.fromkeys(ids)))

    def drop(self, daemon: Daemon, space_id: str, key: str) -> None:
        openwork.agree_order(daemon, space_id, self._shelf(key), [])

    @staticmethod
    def _shelf(key: str) -> openwork.Shelf:
        if key not in openwork.SHELVES:
            raise Unfit("nothing is in that order")
        return key


class Runs(Part):
    kind = "run"

    @staticmethod
    def _body(run: Run, goals: set[str]) -> Body:
        return {k: v for k, v in run.wire(goals).items() if k not in _OF_ITS_COMPUTER}

    @staticmethod
    def _goals(daemon: Daemon, space_id: str) -> set[str]:
        return {g["id"] for g in openwork.listed(daemon, space_id, "goals")}

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        own, goals = RunTable(daemon.store).of_space(space_id), self._goals(daemon, space_id)
        for run in reversed(own):
            yield run.id, self._body(run, goals)
        # One without a version is from an earlier time together. It is not this computer's to tell of:
        # whoever made it does, and knows how it ended.
        mine = {run.id for run in own}
        for r in daemon.store.query(
            "SELECT r.id, r.body FROM both_runs r JOIN both_items i ON i.space_id = r.space_id"
            " AND i.kind = 'run' AND i.key = r.id WHERE r.space_id = ? ORDER BY r.started, r.id",
            (space_id,),
        ):
            if r["id"] not in mine:
                yield r["id"], json.loads(r["body"])

    def read(self, daemon: Daemon, space_id: str, key: str) -> Body | None:
        own = RunTable(daemon.store).get(key)
        if own is not None:
            return self._body(own, self._goals(daemon, space_id)) if own.space_id == space_id else None
        rows = daemon.store.query("SELECT body FROM both_runs WHERE space_id = ? AND id = ?", (space_id, key))
        body: Body | None = json.loads(rows[0]["body"]) if rows else None
        return body

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        if not _RUN.match(key) or body.get("id") != key:
            raise Unfit("that is no run")
        if RunTable(daemon.store).get(key) is not None:  # made here: what is known here of it is the truth
            return
        if body.get("status") not in typing.get_args(RunStatus) or not isinstance(body.get("checks"), list):
            raise Unfit("a run does not stand like that")
        for field in ("goal", "agent", "branch", "started"):
            _text(body, field, 1000)
        kept: dict[str, Any] = {k: v for k, v in body.items() if k not in _OF_ITS_COMPUTER}
        daemon.store.run(
            "INSERT INTO both_runs(space_id, id, device, status, started, body) VALUES (?,?,?,?,?,?)"
            " ON CONFLICT(space_id, id) DO UPDATE SET device = excluded.device, status = excluded.status,"
            " started = excluded.started, body = excluded.body",
            (space_id, key, device, body["status"], body["started"], json.dumps(kept, ensure_ascii=False)),
        )
        openwork.touch(daemon, space_id)

    def drop(self, daemon: Daemon, space_id: str, key: str) -> None:
        daemon.store.run("DELETE FROM both_runs WHERE space_id = ? AND id = ?", (space_id, key))


PARTS: tuple[Part, ...] = (Began(), Priorities(), Goals(), Order(), Runs())

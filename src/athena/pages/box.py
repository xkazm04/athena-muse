"""The box under a page: how she changes it (at once, or shown first), what waits there for a yes, what was
left, and what was said last: one row a project (`page_boxes`). And one sentence at a time in a project."""

from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from typing import TYPE_CHECKING, Any, NotRequired, TypedDict

from athena import clock
from athena.codes import english, said
from athena.contracts import ChangeWay, PageProposal, PageView, Phrase
from athena.errors import ApiError
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

#: So many things that were left she remembers, and so many sentences with her answers.
LEFT_MAX, TALK_MAX = 40, 6


class Left(TypedDict):
    words: str
    sign: str  # what it would have done, by what it changes and to what


class Exchange(TypedDict):
    said: str
    answer: str


class Held(TypedDict):
    """A proposal as it waits: what the window shows, and what each part would write (`offered`)."""

    shown: PageProposal
    parts: dict[str, Any]
    of: NotRequired[list[int]]  # the entries it was carried on from


class Back(TypedDict):
    """Words whose page did not open: they stand in the box again, the same day."""

    id: str
    words: str
    why: Phrase
    day: str


class Body(TypedDict):
    left: list[Left]
    talk: list[Exchange]
    waits: NotRequired[Held]
    back: NotRequired[Back]


class Box:
    def __init__(self, mode: ChangeWay = "do", body: Body | None = None) -> None:
        self.mode = mode
        self.body: Body = body or {"left": [], "talk": []}


def get(daemon: Daemon, space_id: str) -> Box:
    rows = daemon.store.query("SELECT mode, body FROM page_boxes WHERE space_id = ?", (space_id,))
    return Box("ask" if rows[0]["mode"] == "ask" else "do", json.loads(rows[0]["body"])) if rows else Box()


def put(daemon: Daemon, space_id: str, now: Box) -> None:
    now.body["left"] = now.body["left"][-LEFT_MAX:]
    now.body["talk"] = now.body["talk"][-TALK_MAX:]
    daemon.store.run(
        "INSERT INTO page_boxes(space_id, mode, body) VALUES (?,?,?)"
        " ON CONFLICT(space_id) DO UPDATE SET mode = excluded.mode, body = excluded.body",
        (space_id, now.mode, json.dumps(now.body, ensure_ascii=False)),
    )


def mode(daemon: Daemon, space_id: str, way: ChangeWay) -> PageView:
    """She changes this page so from now on. What waits for a yes goes on waiting; a signature is asked for
    either way."""
    from athena.pages import store

    if store.view(daemon, space_id)["state"] == "none":
        raise ApiError("unknown_ref", "this project has no page yet")
    with daemon.store.tx():
        now = get(daemon, space_id)
        now.mode = way
        put(daemon, space_id, now)
    return store.view(daemon, space_id)


def told(daemon: Daemon, space_id: str, view: PageView) -> None:
    """Lays into the view what the window shows at the box."""
    now, params = get(daemon, space_id), Params(daemon.settings)
    if now.mode != "do":
        view["change_mode"] = now.mode
    if "waits" in now.body:
        view["proposal"] = now.body["waits"]["shown"]
    back = now.body.get("back")
    if back and back["day"] == clock.now_iso()[:10]:
        why = back["why"]
        view["back"] = {"id": back["id"], "words": back["words"], "why": english(why), "why_code": why}
    if params.on("page_carry") and view["own"]["rev"]:
        view["carry_ms"] = int(params.number("page_carry_quiet_ms"))


# --- one sentence at a time ------------------------------------------------------------------------------

#: The projects in which a sentence or an entry is being read now: whether quietly, behind an entry.
_reads: dict[tuple[int, str], bool] = {}
_free = threading.Condition()


@contextmanager
def one(daemon: Daemon, space_id: str, *, quiet: bool = False) -> Iterator[None]:
    """Held while she reads what was typed or entered: a second one waits in the box, with its words. `quiet`:
    behind an entry, where nobody sees her at work; a sentence waits for that instead of being refused."""
    key = (id(daemon.store), space_id)
    with _free:
        while not quiet and _reads.get(key):
            _free.wait()
        if key in _reads:
            raise ApiError("space_busy", said("own.say.busy"))
        _reads[key] = quiet
    try:
        yield
    finally:
        with _free:
            del _reads[key]
            _free.notify_all()

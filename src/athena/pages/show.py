"""The one door a page is shown through: a ticket for the window, then the page for the shell that holds it.
On a trial the page gets a changed copy of its records and its day, and nothing it does there is kept."""

from __future__ import annotations

import re
import secrets
import threading
from collections.abc import Mapping
from copy import deepcopy
from dataclasses import dataclass
from datetime import date, timedelta
from hashlib import sha256
from typing import TYPE_CHECKING, Any
from weakref import WeakKeyDictionary

from athena import clock
from athena.contracts import OwnField, OwnSet, PageDay, PageRecord, PageShowBody
from athena.errors import ApiError
from athena.own import kinds, workdays
from athena.pages import compose, kept, store, versions
from athena.settings import PERSON_NAME_KEY

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.store import Store

#: How long a ticket may lie before the shell brings it; it opens the page once.
TICKET_S = 30
#: The most tickets that lie at once: the oldest goes. The checks show about ten looks of one page.
TICKETS_MAX = 24
#: How many records the trial `many` holds at least.
MANY = 300
#: The shell asks for this one itself, at every start: a page of ours that tries the walls (walls.js).
WALLS = re.compile(r"walls-(\d{1,5})-(\d{1,5})")
#: The days a page is lived with that are no trial of their own, counted from today.
_DAYS: dict[str, int] = {"today": 0, "first": 0, "tomorrow": 1, "week": 7, "two weeks": 14}
#: What a stranger's record may hold: markup, a sum, line breaks, a name of a hundred letters.
_ODD = (
    '<img src=x onerror="document.title=1"> & <b>bold</b>',
    "=1+1",
    "One line\nand another\r\nand a third",
    "Maximiliane-Theodora von und zu Hohenlohe-Waldenburg-Schillingsfuerst the Younger, called Maxi by us",
)


@dataclass(frozen=True)
class _Lying:
    until: float
    page: bytes
    headers: dict[str, str]


@dataclass(frozen=True)
class Lived:
    """How a project stands on one of the days a page is lived with (`live.after`)."""

    day: str
    records: list[PageRecord]


_tickets: WeakKeyDictionary[Store, dict[str, _Lying]] = WeakKeyDictionary()
_lived: WeakKeyDictionary[Store, dict[str, Mapping[str, Lived]]] = WeakKeyDictionary()
_lock = threading.Lock()


def live(daemon: Daemon, space_id: str, days: Mapping[PageDay, Lived]) -> None:
    """What the trials named after a day show from now on, until the next call; {} forgets it. Without it such
    a trial shows today's records on that day."""
    with _lock:
        _lived.setdefault(daemon.store, {})[space_id] = {str(k): v for k, v in days.items()}


def _later(day: str, by: int) -> str:
    return (date.fromisoformat(day) + timedelta(days=by)).isoformat()


def _many(records: list[PageRecord]) -> list[PageRecord]:
    own = [r for r in records if r["kind"] != "value"]
    out, n = list(records), 2
    while own and len(out) < MANY:
        for record in own:
            copy = deepcopy(record)
            copy["key"] = f"{record['key']}~{n}"
            out.append(copy)
        n += 1
    return out


def _gaps(own: OwnSet, records: list[PageRecord]) -> list[PageRecord]:
    """Each record without one of its fields, another one each time; the one it is called by stays."""
    out = []
    for n, record in enumerate(records):
        spec = next((k for k in own["kinds"] if k["key"] == record["kind"]), None)
        may = [f for f in record["fields"] if spec and f != spec["title"]]
        gone = may[n % len(may)] if may else ""
        out.append({**record, "fields": {k: v for k, v in record["fields"].items() if k != gone}})
    return out  # type: ignore[return-value]


def _odd(own: OwnSet, records: list[PageRecord]) -> list[PageRecord]:
    fields: dict[tuple[str, str], OwnField] = {
        (k["key"], f["key"]): f for k in own["kinds"] for f in k["fields"]
    }
    out, n = deepcopy(records), 0
    for record in out:
        for name in record["fields"]:
            spec = fields.get((record["kind"], name))
            if spec and spec["type"] == "words":
                record["fields"][name] = _ODD[n % len(_ODD)]
            elif spec and spec["type"] in ("number", "money") and n % 5 == 0:
                record["fields"][name] = "about ten"
            n += 1
    return out


def _copy(own: OwnSet, records: list[PageRecord], trial: str) -> list[PageRecord]:
    if trial == "empty":
        return []
    if trial == "one":
        first: dict[str, PageRecord] = {}
        for record in records:
            first.setdefault(record["kind"], record)
        return [r for r in records if r["kind"] == "value" or first[r["kind"]] is r]
    if trial == "many":
        return _many(records)
    if trial == "drafts":
        return [{**r, "guessed": list(r["fields"])} for r in records]
    if trial == "gaps":
        return _gaps(own, records)
    if trial == "odd":
        return _odd(own, records)
    return records


def ticket(daemon: Daemon, space_id: str, body: PageShowBody) -> str:
    """A ticket for one look at one version, in one light; on a trial or `later` at a changed copy of its
    records and its day, where nothing a page does is kept. The page is put together here, so that what is
    wrong with it is said to the window that asks."""
    view = store.view(daemon, space_id)
    n = body.get("n") or (view["version"]["n"] if "version" in view else 0)
    version = next((v for v in versions.every(daemon, space_id) if v["n"] == n), None)
    if version is None:
        raise ApiError("unknown_ref", "there is no such page")
    html = versions.html(daemon, space_id, n)
    if sha256(html.encode()).hexdigest() != version["code"]:
        raise ApiError("unknown_ref", "this page is not the one that was checked")
    own, promise, records = view["own"], version["promise"], kinds.records(daemon, space_id)
    simulated = "simulated" in view  # the kept project lives on a day of its own
    day = kept.case()["day"] if simulated else clock.now().astimezone().date().isoformat()
    trial, later = body.get("trial"), body.get("later", 0)
    if not 0 <= later <= 3660:
        raise ApiError("bad_request", "look at most ten years ahead")
    if trial in _DAYS:
        with _lock:
            then = _lived.get(daemon.store, {}).get(space_id, {}).get(trial)
        day, records = (then.day, then.records) if then else (_later(day, _DAYS[trial]), records)
    elif trial:
        records = _copy(own, records, trial)
    day = _later(day, later)
    summary = daemon.spaces.get(space_id)
    more: dict[str, Any] = {
        "promise": promise,
        "project": summary["name"],
        "person": daemon.settings.get(PERSON_NAME_KEY),
        "sentence": kept.case()["sentence"] if simulated else summary["brief"],
        "words": view["says"]["words"] if "says" in view and view["says"]["day"] == day else [],
        "marks": body.get("words", {}),
        "off": workdays.off(own.get("region"), day),
    }
    on_trial = bool(trial or later)
    if on_trial:
        more["trial"] = trial or "later"
    page, headers = compose.page(
        html,
        own,
        compose.given(own, promise, records),
        day=day,
        look=body["look"],
        began=view.get("began", ""),
        dress=body.get("dress"),
        more=more,
        beside=compose.checks() if on_trial else "",
    )
    given, now = secrets.token_hex(24), clock.monotonic_ms() / 1000
    with _lock:
        lying = _tickets.setdefault(daemon.store, {})
        for old in [k for k, v in lying.items() if v.until < now]:
            del lying[old]
        while len(lying) >= TICKETS_MAX:
            del lying[next(iter(lying))]
        lying[given] = _Lying(now + TICKET_S, page, headers)
    return given


def shown(daemon: Daemon, given: str) -> tuple[bytes, dict[str, str]] | None:
    """The page that ticket stands for, with its headers; None when it was used, is older than `TICKET_S` or
    never was one."""
    if ports := WALLS.fullmatch(given):
        return compose.walls(int(ports[1]), int(ports[2]))
    with _lock:
        lying = _tickets.get(daemon.store, {}).pop(given, None)
    if lying is None or lying.until < clock.monotonic_ms() / 1000:
        return None
    return lying.page, lying.headers

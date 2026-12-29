"""The page as it stands, a press on it, and the one list of what can be taken back."""

from __future__ import annotations

import json
from collections.abc import Sequence
from typing import TYPE_CHECKING, NamedTuple

from athena import called, clock
from athena.codes import Said, said
from athena.contracts import (
    OwnFigureValue,
    OwnListed,
    OwnSet,
    PageActBody,
    PageActed,
    PageBy,
    PagePromise,
    PageRecord,
    PageRow,
    PageVersion,
    PageView,
)
from athena.errors import ApiError
from athena.own import figures, kinds, past, rules
from athena.pages import box, compose, near, plain, runs, versions, visits, wish
from athena.pages.stand import spared

if TYPE_CHECKING:
    from athena.app import Daemon


class Counted(NamedTuple):
    figures: list[OwnFigureValue]
    lists: list[OwnListed]
    passed: list[str]


def counted(own: OwnSet, records: list[PageRecord]) -> Counted:
    """What the signed rules say of these records today."""
    day = past.day_of(clock.now_iso())
    return Counted(
        figures.figures(own, records, day),
        figures.lists(own, records, day),
        figures.passed(own, records, day),
    )


def view(daemon: Daemon, space_id: str) -> PageView:
    """The whole page: what it stands on, its figures and lists today, and the version shown. Without one its
    records come with it, and the window draws the plain view."""
    with daemon.store.still():
        own, records = kinds.of(daemon, space_id), kinds.records(daemon, space_id)
        every = versions.every(daemon, space_id)
        used = next((v for v in every if v["used"]), None)
        began = versions.began(daemon, space_id)
        writes = runs.get(daemon.store, space_id)
        took = runs.took(daemon.store) if writes else {}
    now = counted(own, records)
    out: PageView = {
        "space_id": space_id,
        "state": "in_use" if used else "plain" if own["rev"] else "none",
        "own": own,
        "figures": now.figures,
        "lists": now.lists,
        "passed": now.passed,
    }
    if used:
        out["version"] = used
        today = past.day_of(clock.now_iso())
        if soon := near.near(own, records, today, began or "", called.them(daemon)):
            out["near"] = soon
    else:
        out["records"] = records
    if every and not every[0]["used"] and (used is None or every[0]["n"] > used["n"]):
        out["new"] = every[0]
    if began:
        out["began"] = began
    if writes:
        runs.told(out, writes, used["n"] if used else 0, took)
    box.told(daemon, space_id, out)
    return out


def open_change(daemon: Daemon, space_id: str, *, by: PageBy, words: str, of: Sequence[int] = ()) -> int:
    """A new line in the list of what was done, and its number: everything written under it goes back in one
    Undo. `of`: the lines hers was carried on from."""
    with daemon.store.tx() as db:
        n = int(
            daemon.store.query(
                "SELECT COALESCE(MAX(n), 0) + 1 FROM page_changes WHERE space_id = ?", (space_id,)
            )[0][0]
        )
        # `before` holds the set where the line changed it; NULL: a source was forgotten, no way back
        db.execute(
            "INSERT INTO page_changes(space_id, n, by, words, before, touched, of, day)"
            " VALUES (?,?,?,?,'{}','[]',?,?)",
            (space_id, n, by, words, json.dumps(list(of)) if of else None, past.day_of(clock.now_iso())),
        )
    return n


def _refused(line: str | Said) -> ApiError:
    return ApiError("bad_request", line, 409)


def _promised(promise: PagePromise, there: dict[str, PageRecord], body: PageActBody) -> None:
    """Whether the page may do all of this: only what it promised, and nothing under a name that is taken."""
    may = promise["changes"]

    def named(kind: str, what: str) -> bool:
        return what in may.get(kind, [])

    for row in body.get("put", []):
        kind, key = row["kind"], row["key"]
        old = there.get(f"{kind}:{key}")
        if kind == "value":
            if not named("value", key):
                raise _refused(said("own.act.promise"))
            continue
        if old is None:  # whoever may add one may say what it is
            if not named(kind, "+"):
                raise _refused(said("own.act.promise"))
            continue
        if "was" in row:
            raise _refused(said("own.act.taken"))
        if any(not named(kind, f) for f in (*row.get("fields", {}), *row.get("empty", []))):
            raise _refused(said("own.act.promise"))
    for row in body.get("keep", []):
        old = there.get(f"{row['kind']}:{row['key']}")
        if old is None:
            raise ApiError("unknown_ref", "that is not there any more")
        if row.get("empty") or any(
            not rules.same(v, old["fields"].get(f)) for f, v in row.get("fields", {}).items()
        ):
            raise _refused(said("own.act.promise"))  # "that's right" changes nothing
    for ref in body.get("remove", []):
        if ref not in there:
            raise ApiError("unknown_ref", "that is not there any more")
        if not named(ref.partition(":")[0], "-"):
            raise _refused(said("own.act.promise"))


def act(daemon: Daemon, space_id: str, body: PageActBody) -> PageActed:
    """One press, one line: rows put, confirmed and taken out together, by the person. Refuses a version that
    is not shown, a field the promise does not name, a new key that is taken, and a `careful` field without
    `sure`. `n` 0 is a press on the window's own view or on what it asks, which may change whatever the
    project keeps, also when a page came into use meanwhile. Line 0: everything stood so already."""
    put, keep, remove = body.get("put", []), body.get("keep", []), body.get("remove", [])
    with daemon.records.batch(), daemon.store.tx():
        own, used = kinds.of(daemon, space_id), versions.used(daemon, space_id)
        if body["n"] and not (used and _same_page(daemon, space_id, body["n"], used)):
            raise _refused(said("own.act.old"))
        promise = used["promise"] if used and body["n"] else plain.promise(own)
        shows = used["promise"] if used else promise  # what the page is given back
        writes = runs.get(daemon.store, space_id) if used is None else None
        secret = writes.body["promise"] if writes else shows  # who must not know, before there is a page too
        records = kinds.records(daemon, space_id)
        there = {f"{r['kind']}:{r['key']}": r for r in records}
        _promised(promise, there, body)
        ever = kinds.ever(daemon, space_id)
        if any(ever.get(f"{r['kind']}:{r['key']}") for r in put):  # it was taken out: Undo brings it back
            raise _refused(said("own.act.taken"))
        if not body.get("sure"):
            _careful(own, records, put, remove)
        line = open_change(daemon, space_id, by="person", words=body.get("says", ""))
        some: list[PageRow] = [*put, *keep]
        if some:
            kinds.put_own(
                daemon,
                space_id,
                some,
                by="person",
                origin="person",
                change=line,
                bare=spared(own, secret, some, past.day_of(clock.now_iso())),
            )
        if remove:
            kinds.taken(daemon, space_id, remove, by="person", change=line)
        if line not in versions.touched(daemon, space_id):
            daemon.store.run("DELETE FROM page_changes WHERE space_id = ? AND n = ?", (space_id, line))
            line = 0
        visits.seen(daemon, space_id, line)
        refs = {f"{r['kind']}:{r['key']}" for r in some}
    return _acted(daemon, space_id, shows, line, refs, list(remove))


def _same_page(daemon: Daemon, space_id: str, n: int, used: PageVersion) -> bool:
    """Whether a press on version `n` counts on the one in use: they are one, or she mended it while the
    person was at it, and it promises the same."""
    if n == used["n"]:
        return True
    now = runs.get(daemon.store, space_id)
    if now is None or not {n, used["n"]} <= set(now.body["ours"]):
        return False
    return versions.version(daemon, space_id, n)["promise"] == used["promise"]


def _careful(own: OwnSet, records: list[PageRecord], put: list[PageRow], remove: list[str]) -> None:
    empties: list[PageRow] = []
    for r in records:
        if f"{r['kind']}:{r['key']}" in remove:
            empties.append({"kind": r["kind"], "key": r["key"], "empty": list(r["fields"])})
    for ref, field in kinds.careful(own, records, [*put, *empties]):
        kind = next(k for k in own["kinds"] if k["key"] == ref.partition(":")[0])
        label = next(f["label"] for f in kind["fields"] if f["key"] == field)
        raise _refused(said("own.act.sure", name=label))


def _acted(
    daemon: Daemon, space_id: str, promise: PagePromise, line: int, refs: set[str], removed: list[str]
) -> PageActed:
    """What stands now. The rows go into the page, so they hold what it promised to read and no more."""
    own, records = kinds.of(daemon, space_id), kinds.records(daemon, space_id)
    now = counted(own, records)
    rows = [r for r in records if f"{r['kind']}:{r['key']}" in refs]
    return {
        "change": line,
        "rows": compose.given(own, promise, rows),
        "removed": removed,
        "figures": now.figures,
        "lists": now.lists,
        "passed": now.passed,
    }


def undo(daemon: Daemon, space_id: str, n: int) -> PageActed:
    """Takes line `n` back whole: records, values, rules and page, with what she carried on from it. Refused
    with the later line that touched the same."""
    with daemon.records.batch(), daemon.store.tx():
        lines = {
            int(r["n"]): r
            for r in daemon.store.query(
                "SELECT * FROM page_changes WHERE space_id = ? AND undone IS NULL ORDER BY n", (space_id,)
            )
        }
        if n not in lines or lines[n]["before"] is None:
            raise ApiError("unknown_ref", said("own.undo.gone"), 409)
        whole = {n}
        for m, r in lines.items():
            if whole & set(json.loads(r["of"] or "[]")):
                whole.add(m)
        wrote = versions.touched(daemon, space_id)
        refs = {ref for m in whole for ref in wrote.get(m, [])}
        sets_ = any("own" in json.loads(lines[m]["before"] or "{}") for m in whole)
        page = next((lines[m]["page_before"] for m in sorted(whole) if lines[m]["page_before"]), None)
        for m in sorted(set(lines) - whole, reverse=True):
            later = lines[m]
            same = refs & set(wrote.get(m, [])) or (sets_ and "own" in json.loads(later["before"] or "{}"))
            if m > n and (same or (page and later["page_before"])):
                words = later["words"]
                raise _refused(said("own.undo.later", words=words) if words else said("own.undo.after"))
        for m in sorted(whole, reverse=True):
            kinds.back(daemon, space_id, m)
            daemon.store.run(
                "UPDATE page_changes SET undone = ? WHERE space_id = ? AND n = ?",
                (past.day_of(clock.now_iso()), space_id, m),
            )
        if page:
            versions.shown(daemon, space_id, int(page))
        wish.undone(daemon, space_id, whole)
        visits.seen(daemon, space_id)
        used = versions.used(daemon, space_id)
        promise = used["promise"] if used else plain.promise(kinds.of(daemon, space_id))
        there = {f"{r['kind']}:{r['key']}" for r in kinds.records(daemon, space_id)}
    out = _acted(daemon, space_id, promise, n, refs, sorted(refs - there))
    if sets_ or page:
        out["anew"] = True
    return out

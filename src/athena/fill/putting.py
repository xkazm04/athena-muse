"""What goes into the project's kinds and what is put right there, under the one line of this filling."""

from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.contracts import OwnSet, PageBy, PagePromise, PageRecord, PageRow
from athena.fill import relied, shape, state, witness
from athena.fill.rows import Places, ref_of
from athena.own import kinds, past
from athena.pages import stand, versions
from athena.pages import store as pages

if TYPE_CHECKING:
    from athena.app import Daemon


def places_of(places: Places, some: list[PageRow]) -> dict[str, dict[str, str]]:
    return {r: {f: at for f, at in places.get(r, {}).items()} for r in map(ref_of, some)}


def open_line(
    daemon: Daemon, space_id: str, *, by: PageBy = "athena", words: str = "What you told her and brought"
) -> int:
    return pages.open_change(daemon, space_id, by=by, words=words)


def spared(daemon: Daemon, space_id: str, now: state.Row, own: OwnSet, some: list[PageRow]) -> set[str]:
    """Those who must not know of something, among what stands there and `some`: by the page in use, and
    before there is one by the promise this was signed with. No question is open about them: a choice they
    were not told of stays empty, where "to ask" would put them on the list of those to write to."""
    used = versions.used(daemon, space_id)
    secret = used["promise"].get("kept_from", []) if used else now.body.get("kept_from", [])
    if not secret:
        return set()
    promise = cast(PagePromise, {"kept_from": secret})
    there = kinds.records(daemon, space_id)
    return stand.spared(own, promise, [*there, *some], past.day_of(clock.now_iso()))


def _closed(field: Mapping[str, Any], v: Any, origin: str) -> bool:
    """Whether this says nothing of somebody who must not know but that something is still open."""
    return field["type"] in ("choice", "yes_no") and (origin == "model" or v == relied.neutral(field))


def write(
    daemon: Daemon,
    space_id: str,
    now: state.Row,
    some: list[PageRow],
    origin: str,
    places: Places,
    usual: Mapping[str, Mapping[str, str]] | None = None,
) -> None:
    """Puts rows in where nothing stands yet, under the line of this filling. A draft of hers gives way to
    what was told or read; what the person entered or took out stays as they left it. Somebody who must not
    know gets no open question."""
    own = kinds.of(daemon, space_id)
    bare = spared(daemon, space_id, now, own, some)
    there = {name_of(r): r for r in kinds.records(daemon, space_id)}
    out = {ref for ref, gone in kinds.ever(daemon, space_id).items() if gone}
    rows_: list[PageRow] = []
    for row in some:
        ref, specs = ref_of(row), shape.fields(own, row["kind"], row["key"])
        found = there.get(ref)
        if ref in out or not specs:
            continue
        held, drafts = (found["fields"], found.get("guessed", [])) if found else ({}, [])
        fields = {
            f: v
            for f, v in row.get("fields", {}).items()
            if f in specs
            and not (ref in bare and _closed(specs[f], v, origin))
            and (
                shape.empty(held.get(f))
                or held[f] == relied.neutral(specs[f])
                or (f in drafts and origin != "model")
            )
        }
        if fields:
            rows_.append({"kind": row["kind"], "key": row["key"], "fields": fields})
    rows_ = _linked(own, rows_, set(there))
    if rows_ and now.change is not None:
        by = "file" if origin.startswith("file:") else "athena"
        kinds.put_own(
            daemon,
            space_id,
            rows_,
            by=cast(Any, by),
            origin=origin,
            change=now.change,
            usual=usual,
            places=places,
            bare=bare,
        )


def _linked(own: OwnSet, some: list[PageRow], there: set[str]) -> list[PageRow]:
    """Without the links to what is not there: the person may have taken it out meanwhile."""
    while True:
        keys = there | {ref_of(r) for r in some}
        out: list[PageRow] = []
        for r in some:
            specs = shape.fields(own, r["kind"], r["key"])
            fields = {f: v for f, v in r["fields"].items() if not shape.fits(specs[f], v, keys)[1]}
            if fields:
                out.append({"kind": r["kind"], "key": r["key"], "fields": fields})
        if out == some:
            return out
        some = out


def name_of(r: PageRecord) -> str:
    return f"{r['kind']}:{r['key']}"


def to_read(daemon: Daemon, space_id: str, held: list[PageRow]) -> list[PageRecord]:
    """What the second reader looks at: what she wrote down as told, her drafts, and what waits for it. What
    the person entered by hand was never in the talk, and is not read."""
    pressed = {str(r["key"]) for r in daemon.records.own_rows(space_id) if r["by"] != "athena"}
    out: dict[str, PageRecord] = {}
    for r in kinds.records(daemon, space_id):
        drafts = r.get("guessed", [])
        fields = {
            f: v
            for f, v in r["fields"].items()
            if f in drafts or name_of(r) not in pressed or of_talk(r.get("sources", {}).get(f, {}))
        }
        if fields:
            out[name_of(r)] = {**r, "fields": fields, "guessed": [f for f in drafts if f in fields]}
    for row in held:
        ref = ref_of(row)
        waits = row["fields"]
        if ref in out:
            old = out[ref]
            told_: dict[str, Any] = {f: {"origin": "person", "day": old["source"]["day"]} for f in waits}
            out[ref] = {
                **old,
                "fields": {**old["fields"], **waits},
                "guessed": [f for f in old.get("guessed", []) if f not in waits],
                "sources": {**old.get("sources", {}), **told_},
            }
        else:
            out[ref] = {
                "kind": row["kind"],
                "key": row["key"],
                "fields": waits,
                "source": {"origin": "person", "day": ""},
                "changed": "",
                "turn": 0,
            }
    return list(out.values())


def of_talk(source: Mapping[str, Any]) -> bool:
    return source.get("origin") == "person" and "at" in source


def put_right(
    daemon: Daemon, space_id: str, own: OwnSet, now: state.Row, claims: list[witness.Claim]
) -> None:
    """What was not said: a loose field becomes her draft, and only this field; any other goes back to what it
    says while nobody has said anything, or is emptied. A record whose name was not said goes."""
    assert now.change is not None or not claims
    if now.change is None:
        return
    there = {name_of(r): r for r in kinds.records(daemon, space_id)}
    empty: dict[str, list[str]] = {}
    drafts: dict[str, dict[str, Any]] = {}
    gone: list[str] = []
    bare = spared(daemon, space_id, now, own, [])
    specs = {(k["key"], f["key"]): f for k in own["kinds"] for f in k["fields"]}
    marked = {(k["key"], f["key"]) for k in own["kinds"] for f in k["fields"] if f.get("careful")}
    for c in claims:
        r = there.get(c.record)
        if r is None or not relied.same(r["fields"].get(c.field), c.says):
            continue  # it waits, or the person has put it right themselves
        if (r["kind"], c.field) in marked:
            now.body["sure"].append(
                {"record": c.record, "field": c.field, "says": c.says, "origin": "person", "why": "relied"}
            )
        elif c.weight != "loose" and c.field == shape.title(own, r["kind"]) and r["kind"] != "value":
            gone.append(c.record)
        else:
            empty.setdefault(c.record, []).append(c.field)
            spec = specs.get((r["kind"], c.field))
            if c.weight == "loose" and not (c.record in bare and spec and _closed(spec, c.says, "model")):
                drafts.setdefault(c.record, {})[c.field] = c.says
    if gone:
        kinds.taken(daemon, space_id, gone, by="athena", change=now.change)

    def row(ref: str, **what: Any) -> PageRow:
        kind, _, key = ref.partition(":")
        return cast(PageRow, {"kind": kind, "key": key, **what})

    off = [row(ref, empty=f) for ref, f in empty.items() if ref not in gone]
    hers = [row(ref, fields=f) for ref, f in drafts.items() if ref not in gone]
    for some, origin in ((off, "person"), (hers, "model")):
        if some:
            kinds.put_own(daemon, space_id, some, by="athena", origin=origin, change=now.change, bare=bare)

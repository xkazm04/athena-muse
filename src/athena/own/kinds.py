"""The kinds a project keeps for itself, and their records (docs/features/own-kinds.md). The set stands in
tables of its own (`own/sets.py`); a record is a row of `records` of the kind `own`, its key "kind:key", each
revision a step of one line of what was done (`own/past.py`)."""

from __future__ import annotations

import re
from collections.abc import Collection, Mapping
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.codes import said
from athena.contracts import (
    OwnBody,
    OwnKind,
    OwnSet,
    OwnValue,
    PageBy,
    PageRecord,
    PageRow,
    RecordBy,
    RecordItem,
    RecordOrigin,
)
from athena.errors import ApiError
from athena.own import check, past, rules, sets, values
from athena.own.past import Kept, Names, Ref
from athena.store import readable

if TYPE_CHECKING:
    from athena.app import Daemon

#: Who a row is written by: a file and an Undo are no writers of their own.
_BY: dict[PageBy, RecordBy] = {
    "athena": "athena",
    "person": "person",
    "file": "daemon",
    "back": "person",
}
KEY_MAX = 120
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


def of(daemon: Daemon, space_id: str) -> OwnSet:
    """All the project keeps that is its own, as it stands now; an empty set of revision 0 before there is
    any."""
    return sets.of(daemon.store, space_id, daemon.settings.locale()["locale"])


def _kept(daemon: Daemon, space_id: str, own: OwnSet, day: str | None = None) -> dict[Ref, Kept]:
    return past.read(daemon.records.own_rows(space_id), Names(own), day)


def put_set(
    daemon: Daemon, space_id: str, new: OwnSet, *, by: PageBy, words: str, change: int | None = None
) -> int:
    """Keeps a changed set as one line of what was done and answers its new revision. Refuses, with the
    number of records, one that would lose what a field holds. `change`: the line it belongs to, where a
    sentence changed records with it; without one it opens its own."""
    from athena.pages import store as pages

    wrong = check.faults(new)
    if wrong:
        raise ApiError("bad_request", "\n".join(wrong))
    with daemon.store.tx():
        old = of(daemon, space_id)
        out = sets.follow(old, new)
        sets.refuse(sets.losses(old, out, _kept(daemon, space_id, old)))
        line = pages.open_change(daemon, space_id, by=by, words=words) if change is None else change
        return _keep_set(daemon, space_id, old, out, line)


def _keep_set(daemon: Daemon, space_id: str, old: OwnSet, new: OwnSet, line: int) -> int:
    out: OwnSet = {**new, "rev": old["rev"] + 1}
    sets.keep(daemon.store, space_id, out)
    sets.stood_before(daemon.store, space_id, line, old)
    return out["rev"]


def records(daemon: Daemon, space_id: str, *, day: str | None = None) -> list[PageRecord]:
    """Every own record, made of all its revisions, in the order they were first kept; `day`: as they stood
    at the end of that day."""
    with daemon.store.still():
        kept = _kept(daemon, space_id, of(daemon, space_id), day)
    return _shown(kept, [ref for ref, k in kept.items() if k.now is not None])


def several(daemon: Daemon, spaces: list[str]) -> dict[str, tuple[OwnSet, list[PageRecord]]]:
    """`of` and `records` of these projects at once, in reads whose number does not grow with them. One that
    cannot be read is left out and logged."""
    if not spaces:
        return {}
    with daemon.store.still():
        owns, rows = sets.several(daemon.store, spaces), daemon.records.own_rows_of(spaces)

    def read(space_id: str) -> tuple[str, tuple[OwnSet, list[PageRecord]]]:
        kept = past.read(rows.get(space_id, []), Names(owns[space_id]))
        there = [ref for ref, k in kept.items() if k.now is not None]
        return space_id, (owns[space_id], _shown(kept, there))

    return dict(readable("a project's own records", owns, read))


def _shown(kept: Mapping[Ref, Kept], refs: list[Ref]) -> list[PageRecord]:
    told = {k.now.turn for (kind, _), k in kept.items() if kind == "value" and k.now is not None}
    return [past.record(ref, kept[ref], told) for ref in refs]


def items(daemon: Daemon, space_id: str, refs: list[str]) -> list[RecordItem]:
    """The newest row of each of these records ("kind:key"), for a reader of rows."""
    kept = _kept(daemon, space_id, of(daemon, space_id))
    there = [
        kept[(kind, key)].row for kind, _, key in (r.partition(":") for r in refs) if (kind, key) in kept
    ]
    return daemon.records.own_items(space_id, there)


def ever(daemon: Daemon, space_id: str) -> dict[str, bool]:
    """ "kind:key" of every record there ever was -> whether somebody took it out."""
    kept = _kept(daemon, space_id, of(daemon, space_id))
    return {f"{kind}:{key}": bool(k.steps) and k.now is None for (kind, key), k in kept.items()}


def careful(own: OwnSet, there: list[PageRecord], rows: list[PageRow]) -> list[tuple[str, str]]:
    """The fields these rows would change or empty that keep somebody safe: ("kind:key", field). A press of
    the person does it once they said they are sure; her own calls leave such a row out and offer it."""
    marked = {k["key"]: {f["key"] for f in k["fields"] if f.get("careful")} for k in own["kinds"]}
    held = {(r["kind"], r["key"]): r["fields"] for r in there}
    out = []
    for row in rows:
        now, put = held.get((row["kind"], row["key"]), {}), row.get("fields", {})
        for f in sorted(marked.get(row["kind"], set())):
            touched = f in row.get("empty", []) or (f in put and not rules.same(put[f], now.get(f)))
            if touched and not rules.empty(now.get(f)):
                out.append((f"{row['kind']}:{row['key']}", f))
    return out


class _Act:
    """One call of `put_own`: the set, what is kept, and what its rows make of it."""

    def __init__(
        self,
        own: OwnSet,
        kept: dict[Ref, Kept],
        origin: str,
        today: str,
        change: int,
        bare: Collection[str] = (),
    ) -> None:
        self.bare = bare
        self.kinds = {k["key"]: k for k in own["kinds"]}
        self.values = {v["key"]: v for v in own["values"]}
        self.kept, self.origin, self.today, self.change = kept, origin, today, change
        self.keys = {f"{kind}:{key}" for (kind, key), k in kept.items() if k.now is not None}
        self.model = origin == "model"

    def fields_of(self, row: PageRow) -> dict[str, Mapping[str, Any]]:
        kind, key = row["kind"], row["key"]
        if kind == "value":
            value: OwnValue | None = self.values.get(key)
            if value is None:
                raise ApiError("bad_request", f'there is no value "{key[:60]}"')
            return {"value": cast(Mapping[str, Any], value)}
        if kind not in self.kinds:
            raise ApiError("bad_request", f'there is no kind "{kind[:60]}"')
        if not key.strip() or len(key) > KEY_MAX or _CONTROL.search(key):
            raise ApiError("bad_request", f"a record's key has 1 to {KEY_MAX} characters")
        return {f["key"]: cast(Mapping[str, Any], f) for f in self.kinds[kind]["fields"]}

    def body(self, row: PageRow, usual: Mapping[str, str], places: Mapping[str, str]) -> OwnBody | None:
        """The record's body after the row; None when it stands so already."""
        kind, key = row["kind"], row["key"]
        ref, fields, name = (kind, key), self.fields_of(row), f"{kind}:{key}"
        put, empty = row.get("fields", {}), row.get("empty", [])
        for f in (*put, *empty):
            if f not in fields:
                raise ApiError("bad_request", f'{name} has no field "{str(f)[:60]}"')
        found = self.kept.get(ref)
        now = found.now if found else None
        was: OwnBody = now.body if now else {"of": kind, "fields": {}}
        given = {f: values.clean(fields[f], v, self.keys, f"{name}, {f}") for f, v in put.items()}
        given |= dict.fromkeys(empty)
        held = {f: v for f, v in {**was["fields"], **given}.items() if v is not None}
        for f, field in fields.items():  # what holds until somebody says otherwise
            open_ = name in self.bare and field["type"] in ("choice", "yes_no")
            if f not in held and "start" in field and (now is None or f in given) and not open_:
                held[f] = field["start"]
        if now is None and not any(v is not None for v in given.values()):
            raise ApiError("bad_request", f"{name} is not there, and nothing was put into it")
        return self._marked(row, was, now is None, given, held, usual, places)

    def _marked(
        self,
        row: PageRow,
        was: OwnBody,
        new: bool,
        given: dict[str, Any],
        held: dict[str, Any],
        usual: Mapping[str, str],
        places: Mapping[str, str],
    ) -> OwnBody | None:
        """Beside what it holds: what nobody told her, and where each field came from."""
        ref = (row["kind"], row["key"])
        old, drafts = was["fields"], list(was.get("guessed", []))
        changed = {f for f in held if old.get(f) != held[f]}
        if self.model:
            drafts += [f for f in given if f in changed and f not in drafts]
            confirmed: set[str] = set()
        else:
            confirmed = set(drafts) & set(given) if row.get("fields") or row.get("empty") else set(drafts)
            drafts = [f for f in drafts if f not in confirmed]
        drafts = [f for f in drafts if f in held]
        sources = {f: s for f, s in was.get("sources", {}).items() if f in held}
        for f in held:
            guess = f in confirmed and sources.get(f, {"origin": "model"})["origin"] == "model"
            if f in changed or guess:
                sources[f] = {"origin": self.origin, "day": self.today}
                if f in given and f in places:
                    sources[f]["at"] = places[f]
        out: OwnBody = {"of": row["kind"], "fields": held, "sources": sources}
        if drafts:
            out["guessed"] = drafts
        trades = {f: t for f, t in {**was.get("usual", {}), **usual}.items() if f in drafts}
        if trades:
            out["usual"] = trades
        asked = self._asked(row, given, held) or was.get("asked")
        if asked:
            out["asked"] = asked
        if new and row.get("was"):
            fields = self.fields_of(row)
            out["was"] = {f: v for f, v in row["was"].items() if f in fields}
        elif "was" in was:
            out["was"] = was["was"]
        told_again = ref[0] == "value" and not self.model and bool(given) and not confirmed
        same = {**was, "sources": sources} == out and not new
        return None if same and not told_again else out

    def _asked(self, row: PageRow, given: dict[str, Any], held: dict[str, Any]) -> str | None:
        """An answer to what came of its day, "no" too: it is asked once."""
        kind: OwnKind | None = self.kinds.get(row["kind"])
        passed = kind.get("passed") if kind else None
        if self.model or passed is None or passed["field"] not in given:
            return None
        day = held.get(passed["day"])
        return self.today if day and str(day)[:10] < self.today else None


def put_own(
    daemon: Daemon,
    space_id: str,
    rows: list[PageRow],
    *,
    by: PageBy,
    origin: str,
    change: int,
    usual: Mapping[str, Mapping[str, str]] | None = None,
    places: Mapping[str, Mapping[str, str]] | None = None,
    bare: Collection[str] = (),
) -> list[PageRecord]:
    """Writes the rows as one step of line `change`, checked against the project's set, and answers them as
    they stand after it. `origin` is where these fields came from: an `OriginKind`, with ":" and its ref where
    it has one ("file:fil_..."). What comes from "model" is `guessed`, field by field, so a record of which
    the person told a part is put in two calls. A row with neither fields nor `empty` says "that's right" to
    all of the record. `usual`: "kind:key" -> field -> the trade it is usual in; `places`: the same,
    -> where in the origin it stood (`OwnSource.at`). `bare`: records in which no question is open: their
    choices begin empty (somebody who must not know is not "to ask"). Refused whole: a field or a
    link that is not there, a value that does not fit, and by "athena" a change of a `careful` field."""
    refs = [(row["kind"], row["key"]) for row in rows]
    if len(set(refs)) < len(refs):
        raise ApiError("bad_request", "each record stands in one act once")
    now = clock.iso(clock.now())
    with daemon.records.batch(), daemon.store.tx():
        own = of(daemon, space_id)
        kept = _kept(daemon, space_id, own)
        act = _Act(own, kept, origin, past.day_of(now), change, bare)
        if by == "athena":
            there = _shown(kept, [ref for ref in refs if ref in kept and kept[ref].now is not None])
            for name, field in careful(own, there, rows):
                kind = act.kinds[name.partition(":")[0]]
                label = next(f["label"] for f in kind["fields"] if f["key"] == field)
                raise ApiError("bad_request", said("own.careful", name=label), 409)
        act.keys |= {f"{kind}:{key}" for kind, key in refs}  # rows of one act may point to each other
        bodies = []
        for row in rows:
            name = f"{row['kind']}:{row['key']}"
            body = act.body(row, (usual or {}).get(name, {}), (places or {}).get(name, {}))
            bodies.append((row, body))
        written = []
        for row, body in bodies:
            if body is None:
                continue
            ref = (row["kind"], row["key"])
            old = kept.get(ref) or Kept(f"{ref[0]}:{ref[1]}", ())
            kept[ref] = past.written_over(old, change, body, origin, act.today)
            written.append((old.row, body))
        daemon.records.put_own(space_id, written, by=_BY[by], origin=_origin(origin), change=change, at=now)
    return _shown(kept, refs)


def _origin(origin: str) -> RecordOrigin:
    from athena.records.store import origin_for

    kind, _, ref = origin.partition(":")
    return origin_for("daemon", cast(RecordOrigin, {"kind": kind, "ref": ref}))


def taken(daemon: Daemon, space_id: str, refs: list[str], *, by: PageBy, change: int) -> list[str]:
    """Takes records out ("kind:key") as a step of line `change`, every revision kept, and answers those it
    took: one that is not there is left out of the answer."""
    now, origin = clock.iso(clock.now()), "model" if by == "athena" else "person"
    out, written = [], []
    with daemon.records.batch(), daemon.store.tx():
        kept = _kept(daemon, space_id, of(daemon, space_id))
        for ref in dict.fromkeys(refs):
            kind, _, key = ref.partition(":")
            found = kept.get((kind, key))
            if found is None or found.now is None:
                continue
            body: OwnBody = {**found.now.body, "gone": True}
            written.append((found.row, body))
            out.append(ref)
        daemon.records.put_own(space_id, written, by=_BY[by], origin=_origin(origin), change=change, at=now)
    return out


def back(daemon: Daemon, space_id: str, change: int) -> tuple[list[PageRecord], list[str]]:
    """Takes line `change` back: each record it wrote stands as it stood before, with the day and the place
    it had then, and the set too where the line changed it. Answers the records as they stand now and those
    that are gone again. Whether a later line touched the same is asked before (`pages.store.undo`)."""
    now = clock.iso(clock.now())
    with daemon.records.batch(), daemon.store.tx():
        own = of(daemon, space_id)
        before = sets.before(daemon.store, space_id, change)
        if before is not None:
            own = sets.follow(own, sets.retired(own, before, _kept(daemon, space_id, own)))
            own["rev"] = _keep_set(daemon, space_id, of(daemon, space_id), own, 0)
        kept = _kept(daemon, space_id, own)
        written, refs = [], []
        for ref, found in kept.items():
            if not any(s.change == change for s in found.steps):
                continue
            there = past.laid(found.steps, found.steps[-1]._replace(change=-change))
            last = there[-1] if there else found.steps[-1]
            body: OwnBody = last.body if there else {**last.body, "gone": True}
            written.append((found.row, body, last.origin))
            refs.append(ref)
            kept[ref] = Kept(found.row, there)
        for row, body, origin in written:
            daemon.records.put_own(
                space_id, [(row, body)], by="person", origin=_origin(origin), change=-change, at=now
            )
    stand = [ref for ref in refs if kept[ref].now is not None]
    return _shown(kept, stand), [f"{kind}:{key}" for kind, key in refs if (kind, key) not in stand]

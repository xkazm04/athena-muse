"""What Athena answers to a sentence or an entry, made into rows of the project's own and written as one line
of what was done: what the person said as theirs, what only she concludes as her draft. What keeps somebody
safe and what came from outside she does not change herself: it is offered, and one press of the person
does it."""

from __future__ import annotations

from collections.abc import Iterator, Mapping, Sequence
from contextlib import suppress
from dataclasses import dataclass, field, replace
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.contracts import (
    OwnFigureValue,
    OwnListed,
    OwnSet,
    PageOffer,
    PagePromise,
    PageRecord,
    PageRow,
)
from athena.errors import ApiError
from athena.fill import shape, talk
from athena.own import kinds, past, rules, words
from athena.pages import plain, runs, store, versions, visits, wish, write
from athena.pages.stand import spared

if TYPE_CHECKING:
    from athena.app import Daemon

#: At most so many things ready to be put on the page with one press.
OFFERS_MAX = 3
#: What a button says of her, at most.
LABEL_MAX = 90
#: What an answer says beside a record's own fields.
_NO_FIELDS = ("kind", "key", "assumed", "fields")
PARTS = ("kinds", "values", "figures", "lists")


@dataclass
class Plan:
    """What is to be written. `bad`: why it cannot be, a line each, for the one time it goes back to her."""

    told: list[PageRow] = field(default_factory=list)
    drafts: list[PageRow] = field(default_factory=list)
    remove: list[str] = field(default_factory=list)
    stand: OwnSet | None = None
    offers: list[PageOffer] = field(default_factory=list)
    page: wish.Changed | None = None
    bad: list[str] = field(default_factory=list)

    @property
    def empty(self) -> bool:
        return not (self.told or self.drafts or self.remove or self.stand or self.page)

    @property
    def refs(self) -> list[str]:
        return list(dict.fromkeys([*map(ref_of, (*self.told, *self.drafts)), *self.remove]))


@dataclass(frozen=True)
class Base:
    """The project as it stood when she was asked."""

    own: OwnSet
    records: list[PageRecord]
    line: int  # the last line of what was done
    page: int  # the version in use, 0 for none
    promise: PagePromise

    @property
    def by(self) -> dict[str, PageRecord]:
        return {f"{r['kind']}:{r['key']}": r for r in self.records}


def ref_of(row: PageRow | PageRecord) -> str:
    return f"{row['kind']}:{row['key']}"


def today() -> str:
    return past.day_of(clock.now_iso())


def last_line(daemon: Daemon, space_id: str) -> int:
    rows = daemon.store.query("SELECT MAX(n) FROM page_changes WHERE space_id = ?", (space_id,))
    return int(rows[0][0] or 0)


def undone(daemon: Daemon, space_id: str, lines: Sequence[int]) -> bool:
    """Whether one of these lines was taken back."""
    rows = daemon.store.query(
        "SELECT n FROM page_changes WHERE space_id = ? AND undone IS NOT NULL", (space_id,)
    )
    return bool({int(r["n"]) for r in rows} & set(lines))


def base(daemon: Daemon, space_id: str) -> Base:
    with daemon.store.still():
        own, used = kinds.of(daemon, space_id), versions.used(daemon, space_id)
        writes = runs.get(daemon.store, space_id) if used is None else None
        promise = used["promise"] if used else writes.body["promise"] if writes else plain.promise(own)
        return Base(
            own,
            kinds.records(daemon, space_id),
            last_line(daemon, space_id),
            used["n"] if used else 0,
            promise,
        )


# --- her answer, read ------------------------------------------------------------------------------------


def _list(x: Any) -> list[Any]:
    return x if isinstance(x, list) else []


def _raw(answer: Mapping[str, Any]) -> Iterator[tuple[str, str, dict[str, Any], Any]]:
    """(kind, key, what is put in, `assumed` as she gave it) of each record and value."""
    said = answer.get("values")
    for key, v in (said if isinstance(said, dict) else {}).items():
        one = v if isinstance(v, dict) and "is" in v else {"is": v}
        yield "value", str(key), {"value": one["is"]}, one.get("assumed")
    for r in _list(answer.get("records")):
        if not isinstance(r, dict):
            continue
        inner = r.get("fields")
        fields = {f: v for f, v in r.items() if f not in _NO_FIELDS}
        fields |= inner if isinstance(inner, dict) else {}
        yield str(r.get("kind") or ""), shape.key_of(r.get("key")), fields, r.get("assumed")


def _stood(own: OwnSet, answer: Mapping[str, Any]) -> tuple[OwnSet | None, list[str]]:
    """The set with what she gives anew in it, each one whole. A mark of care is never lost on the way, and a
    figure that only says it in other words keeps its signature."""
    given = answer.get("stand")
    if not isinstance(given, dict) or not any(_list(given.get(p)) for p in PARTS):
        return None, []
    out: Any = {**own, **{p: list(cast(Any, own)[p]) for p in PARTS}}
    bad = []
    for p in PARTS:
        for new in _list(given.get(p)):
            if not isinstance(new, dict) or not new.get("key"):
                bad.append(f"stand.{p}: each one is an object with its key")
                continue
            at = next((i for i, x in enumerate(out[p]) if x["key"] == new["key"]), None)
            if at is None:
                out[p].append(new)
                continue
            old = out[p][at]
            if p == "kinds":
                held = {f["key"]: f for f in old["fields"]}
                for f in _list(new.get("fields")):
                    if isinstance(f, dict) and held.get(str(f.get("key")), {}).get("careful"):
                        f["careful"] = True
            if p == "figures" and old.get("signed"):
                new = {**new, "signed": old["signed"]}  # taken off again where the rule or its sentence moved
            out[p][at] = new
    return cast(OwnSet, out), bad


def _names(own: OwnSet, records: Sequence[PageRecord]) -> dict[str, str]:
    return words._named(own, list(records))


def named(own: OwnSet, there: Mapping[str, PageRecord], row: PageRow) -> str:
    """What the record of a row is called: by what stands there, or by the row itself."""
    old = there.get(ref_of(row))
    if old is not None:
        return _names(own, list(there.values()))[ref_of(row)] if row["kind"] != "value" else _label(own, row)
    return shape.named(own, row["kind"], row["key"], row.get("fields", {}))


def _label(own: OwnSet, row: PageRow) -> str:
    return shape.named(own, row["kind"], row["key"], {})


def _guarded(own: OwnSet, there: Mapping[str, PageRecord], row: PageRow, hers: bool) -> set[str]:
    """The fields of a row she does not write herself: what came from outside, what keeps somebody safe and
    is filled, and what keeps somebody safe where only she thinks so."""
    names = {*row.get("fields", {}), *row.get("empty", [])}
    old = there.get(ref_of(row))
    out = set()
    if old is not None:
        whole = not write._ours(old["source"]["origin"])
        out |= names if whole else names & write._from_outside(old)
        out |= {f for _, f in kinds.careful(own, [old], [row])}
    if hers:
        spec = shape.fields(own, row["kind"], row["key"])
        out |= {f for f in names if spec.get(f, {}).get("careful")}
    return out


def _cut(row: PageRow, keep: set[str]) -> PageRow | None:
    out: PageRow = {"kind": row["kind"], "key": row["key"]}
    if some := {f: v for f, v in row.get("fields", {}).items() if f in keep}:
        out["fields"] = some
    if gone := [f for f in row.get("empty", []) if f in keep]:
        out["empty"] = gone
    return out if len(out) > 2 else None


def _offered(own: OwnSet, there: Mapping[str, PageRecord], rows: list[PageRow]) -> list[PageOffer]:
    """What the person does themselves with one press, said by its names and not by hers."""
    out: list[PageOffer] = []
    for row in rows:
        spec = shape.fields(own, row["kind"], row["key"])
        said = [
            f"{spec[f]['label']}: {words.said(row.get('fields', {}).get(f)) or '-'}"
            for f in (*row.get("fields", {}), *row.get("empty", []))
        ]
        out.append({"label": f"{named(own, there, row)}, {', '.join(said)}"[:LABEL_MAX], "rows": [row]})
    if len(out) > OFFERS_MAX:
        rest = out[OFFERS_MAX - 1 :]
        whole = ", ".join(o["label"].partition(",")[0] for o in rest)
        out = [
            *out[: OFFERS_MAX - 1],
            {"label": whole[:LABEL_MAX], "rows": [r for o in rest for r in o["rows"]]},
        ]
    return out


def read(
    answer: Mapping[str, Any], now: Base, *, drafts_stay: bool = False, not_these: set[str] | None = None
) -> Plan:
    """The rows of an answer. `drafts_stay`: a draft of hers that only moves stays one unless she says it was
    told (`"assumed": false`); `not_these`: records she must leave alone here."""
    stand, bad = _stood(now.own, answer)
    own, there, out = stand or now.own, now.by, Plan(stand=stand, bad=bad)
    given = list(_raw(answer))
    keys = {*there, *(f"{kind}:{key}" for kind, key, _, _ in given)}
    guarded: list[PageRow] = []
    seen: set[str] = set()
    for kind, key, fields, assumed in given:
        ref, spec = f"{kind}:{key}", shape.fields(own, kind, key)
        if not key or not spec:
            what = f'value "{key[:60]}"' if kind == "value" else f'kind "{kind[:60]}"'
            out.bad.append(f"there is no {what}" if key else f"a record of {what} has no key")
            continue
        if ref in seen:
            out.bad.append(f'"{ref}" stands in your answer more than once')
            continue
        seen.add(ref)
        if ref in (not_these or set()):
            out.bad.append(f'"{ref}" is not yours to change now: leave it as it is')
            continue
        old = there.get(ref)
        rows: dict[bool, PageRow] = {}
        for f, v in fields.items():
            if f not in spec:
                out.bad.append(f'"{ref}" has no field "{str(f)[:60]}"')
                continue
            value, wrong = shape.fits(spec[f], v, keys)
            if wrong:
                out.bad.append(f"{ref}, {wrong}")
                continue
            held = old["fields"].get(f) if old else None
            if value == held and isinstance(value, bool) == isinstance(held, bool):
                continue
            hers = f in assumed if isinstance(assumed, list) else assumed is True
            if drafts_stay and assumed is None and old and f in old.get("guessed", []):
                hers = True
            row = rows.setdefault(hers, {"kind": kind, "key": key})
            if value is None:
                row.setdefault("empty", []).append(f)
            else:
                row.setdefault("fields", {})[f] = value
        for hers, row in rows.items():
            kept_back = _guarded(own, there, row, hers)
            if stopped := _cut(row, kept_back):
                guarded.append(stopped)
            names = {*row.get("fields", {}), *row.get("empty", [])}
            if free := _cut(row, names - kept_back):
                (out.drafts if hers else out.told).append(free)
    _removed(answer, now, out, not_these or set())
    _fallen(now, own, out, {f"{k}:{key}": f for k, key, f, _ in given}, not_these or set())
    out.offers = _offered(own, there, guarded)
    out.offers += _hers(answer, own, keys, OFFERS_MAX - len(out.offers))
    return out


def _removed(answer: Mapping[str, Any], now: Base, out: Plan, not_these: set[str]) -> None:
    there = now.by
    marked = {k["key"]: {f["key"] for f in k["fields"] if f.get("careful")} for k in now.own["kinds"]}
    for ref in dict.fromkeys(str(x) for x in _list(answer.get("remove"))):
        old = there.get(ref)
        if old is None:
            out.bad.append(f'there is no record "{ref[:80]}" to take out')
        elif ref in not_these:
            out.bad.append(f'"{ref}" is not yours to take out now: leave it')
        elif write._from_outside(old):
            out.bad.append(f'"{ref}" holds what came from outside: only the person takes it out')
        elif any(not rules.empty(old["fields"].get(f)) for f in marked.get(old["kind"], ())):
            out.bad.append(f'"{ref}" keeps somebody safe: only the person takes it out')
        else:
            out.remove.append(ref)
    out.told = [r for r in out.told if ref_of(r) not in out.remove]
    out.drafts = [r for r in out.drafts if ref_of(r) not in out.remove]


def _fallen(
    now: Base, own: OwnSet, out: Plan, given: Mapping[str, Mapping[str, Any]], not_these: set[str]
) -> None:
    """A day she had only drafted falls with what it stood on: a record that goes, or whose day is emptied,
    named that day, the two are linked, and nothing else that stays names it. What her answer gives anew she
    has thought of herself."""
    if not (out.remove or any(r.get("empty") for r in (*out.told, *out.drafts))):
        return
    there, gone = now.by, dict[str, set[str]]()
    kept = {ref: _days(own, r) for ref, r in there.items() if ref not in out.remove}
    for ref in out.remove:
        gone[ref] = _days(own, there[ref])
    for row in (*out.told, *out.drafts):
        if (ref := ref_of(row)) in there and row.get("empty"):
            left = {f: v for f, v in there[ref]["fields"].items() if f not in row["empty"]}
            kept[ref] = _days(own, {**there[ref], "fields": left})
            gone[ref] = _days(own, there[ref]) - kept[ref]
    stays = {day for days_ in kept.values() for day in days_}
    for ref, r in there.items():
        if ref in out.remove or ref in not_these:
            continue
        lost = {d for of, days_ in gone.items() if _linked(own, there[of], r) for d in days_} - stays
        spec = shape.fields(own, r["kind"], r["key"])
        empty = [
            f
            for f in r.get("guessed", [])
            if _is_day(spec, f) and f not in given.get(ref, {}) and str(r["fields"].get(f))[5:] in lost
        ]
        if empty:
            there_is = next((x for x in out.drafts if ref_of(x) == ref), None)
            if there_is is None:
                out.drafts.append({"kind": r["kind"], "key": r["key"], "empty": empty})
            else:
                there_is["empty"] = [*there_is.get("empty", []), *empty]


def _days(own: OwnSet, r: PageRecord) -> set[str]:
    """The days a record names in its words, and those the person gave it, as "01-11". A day field she
    drafted names none."""
    spec, held = shape.fields(own, r["kind"], r["key"]), r["fields"]
    out = {str(v)[5:] for f, v in held.items() if _is_day(spec, f) and v and f not in r.get("guessed", [])}
    said = " \n ".join(str(v) for f, v in held.items() if isinstance(v, str) and not _is_day(spec, f))
    return out | {f"{month:02}-{day:02}" for month, day in talk.days(said)}


def _is_day(spec: Mapping[str, Any], f: str) -> bool:
    return bool(spec.get(f, {}).get("type") == "day")


def _linked(own: OwnSet, a: PageRecord, b: PageRecord) -> bool:
    def points(x: PageRecord, to: PageRecord) -> bool:
        for f, spec in shape.fields(own, x["kind"], x["key"]).items():
            if spec["type"] in ("link", "links") and spec.get("kind") == to["kind"]:
                held = x["fields"].get(f)
                if to["key"] in (held if isinstance(held, list) else [held]):
                    return True
        return False

    return points(a, b) or points(b, a)


def _hers(answer: Mapping[str, Any], own: OwnSet, keys: set[str], most: int) -> list[PageOffer]:
    """What she advises, ready for one press; an offer in which something does not fit is left out whole."""
    out: list[PageOffer] = []
    for one in _list(answer.get("offer")):
        if not isinstance(one, dict) or not isinstance(one.get("label"), str) or len(out) >= most:
            continue
        rows: list[PageRow] = []
        mine = {f"{kind}:{key}" for kind, key, _, _ in _raw(one)}
        fits = True
        for kind, key, fields, _ in _raw(one):
            spec = shape.fields(own, kind, key)
            put: dict[str, Any] = {}
            for f, v in fields.items():
                value, wrong = shape.fits(spec[f], v, keys | mine) if f in spec else (None, "no field")
                fits = fits and not wrong
                if value is not None:
                    put[f] = value
            if key and put:
                rows.append({"kind": kind, "key": key, "fields": put})
        if fits and rows and one["label"].strip():
            out.append({"label": " ".join(one["label"].split())[:LABEL_MAX], "rows": rows})
    return out


# --- written ---------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Laid:
    line: int  # 0: everything stood so already
    own: OwnSet
    records: list[PageRecord]
    figures: list[OwnFigureValue]
    lists: list[OwnListed]
    passed: list[str]
    refs: list[str]  # "kind:key" of what the line wrote and is there
    removed: list[str]
    stands: list[str]  # the keys of kinds, values, figures and lists that are new or changed


def lay(
    daemon: Daemon, space_id: str, plan: Plan, promise: PagePromise, said: str, of: Sequence[int] = ()
) -> Laid:
    """Writes the plan as one line of hers, whole or not at all."""
    with daemon.records.batch(), daemon.store.tx():
        before = kinds.of(daemon, space_id)
        line = store.open_change(daemon, space_id, by="athena", words=said, of=of)
        if plan.stand is not None:
            kinds.put_set(daemon, space_id, plan.stand, by="athena", words=said, change=line)
        _put(daemon, space_id, plan, promise, line)
        gone = kinds.taken(daemon, space_id, plan.remove, by="athena", change=line) if plan.remove else []
        wrote = versions.touched(daemon, space_id).get(line, [])
        if not wrote and plan.stand is None:
            daemon.store.run("DELETE FROM page_changes WHERE space_id = ? AND n = ?", (space_id, line))
            line = 0
        visits.seen(daemon, space_id, line)
        own, records = kinds.of(daemon, space_id), kinds.records(daemon, space_id)
    now = store.counted(own, records)
    return Laid(
        line,
        own,
        records,
        now.figures,
        now.lists,
        now.passed,
        [ref for ref in wrote if ref not in gone],
        gone,
        _changed(before, own) if plan.stand is not None else [],
    )


def _put(daemon: Daemon, space_id: str, plan: Plan, promise: PagePromise, line: int) -> None:
    own, there = kinds.of(daemon, space_id), kinds.records(daemon, space_id)
    bare = spared(own, promise, [*there, *plan.told, *plan.drafts], today())

    def put(some: list[PageRow], origin: str) -> None:
        if some:
            kinds.put_own(daemon, space_id, some, by="athena", origin=origin, change=line, bare=bare)

    told, held = {ref_of(r) for r in plan.told}, {ref_of(r) for r in there}
    whole = [r for r in plan.drafts if ref_of(r) not in told and ref_of(r) not in held]
    try:
        put(plan.told, "person")
    except ApiError:  # something they told points to a new record that is all hers
        if not whole:
            raise
        put(whole, "model")
        put(plan.told, "person")
        put([r for r in plan.drafts if r not in whole], "model")
    else:
        put(plan.drafts, "model")


def _changed(old: OwnSet, new: OwnSet) -> list[str]:
    was = {(p, x["key"]): x for p in PARTS for x in cast(Any, old)[p]}
    return [x["key"] for p in PARTS for x in cast(Any, new)[p] if was.get((p, x["key"])) != x]


def unmoved(now: Base) -> Laid:
    """How everything stands when nothing is written."""
    counted = store.counted(now.own, now.records)
    return Laid(0, now.own, now.records, counted.figures, counted.lists, counted.passed, [], [], [])


class _Back(Exception):
    """Takes a trial out of the database again."""


def tried(daemon: Daemon, space_id: str, plan: Plan, promise: PagePromise) -> Laid:
    """How everything would stand after it. Nothing is kept and nobody is told; what does not fit raises
    ApiError in words."""
    out: Laid | None = None
    with daemon.records.unheard(), suppress(_Back), daemon.store.tx():
        out = lay(daemon, space_id, plan, promise, "")
        raise _Back
    assert out is not None
    return out


def since(plan: Plan, was: Base, now: Base) -> Plan:
    """The plan without what the person entered or took out themselves while she was thinking."""
    if (plan.stand is not None and now.own["rev"] != was.own["rev"]) or (plan.page and now.page != was.page):
        raise ApiError("space_busy", _moved())
    old, new = was.by, now.by

    def free(row: PageRow) -> PageRow | None:
        ref = ref_of(row)
        a, b = old.get(ref), new.get(ref)
        if (a is None) != (b is None):
            return None
        names = {*row.get("fields", {}), *row.get("empty", [])}
        if a is None or b is None:
            return row
        return _cut(row, {f for f in names if a["fields"].get(f) == b["fields"].get(f)})

    def same(ref: str) -> bool:
        a, b = old.get(ref), new.get(ref)
        return b is not None and a is not None and a["turn"] == b["turn"]

    return replace(
        plan,
        told=[r for r in map(free, plan.told) if r],
        drafts=[r for r in map(free, plan.drafts) if r],
        remove=[ref for ref in plan.remove if same(ref)],
    )


def _moved() -> Any:
    from athena.codes import said

    return said("own.say.moved")

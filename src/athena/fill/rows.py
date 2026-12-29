"""The first records of a page, from what was said (surface `fill`, told by `fill.md`): field by field, what
the person said with the line it was said in, and what is a draft of hers."""

from __future__ import annotations

import json
from collections.abc import Mapping
from dataclasses import dataclass, field
from functools import cache
from importlib import resources
from typing import Any

from athena.buildup.trade import Missing
from athena.calls import Call, first_object
from athena.contracts import FillAsk, OwnSet, PageRow
from athena.engine import EngineError
from athena.fill import relied, shape
from athena.fill import talk as talks
from athena.pages import kept

#: More records than this are not put in at once; `fill.md` asks for at most 60.
ROWS_MAX = 120
Places = Mapping[str, Mapping[str, str]]


@dataclass(frozen=True)
class Filled:
    #: What the person said themselves, and what is a draft of hers: the same record may stand in both, each
    #: with its own fields (`own.kinds.put_own` with the origin "person", then "model").
    told: list[PageRow]
    drafted: list[PageRow]
    #: "kind:key" -> field -> the trade this draft is usual in.
    usual: Mapping[str, Mapping[str, str]] = field(default_factory=dict)
    asks: list[FillAsk] = field(default_factory=list)
    #: What still does not fit the set after it went back once, a line each.
    left: list[str] = field(default_factory=list)
    #: "kind:key" -> field -> the line of the talk it was said in ("t3.2").
    places: Places = field(default_factory=dict)
    #: What others would rely on, as she read it: none of it stands before the second reader found the words.
    held: list[PageRow] = field(default_factory=list)


@cache
def told() -> str:
    """The instructions of the call."""
    return resources.files("athena").joinpath("fill", "fill.md").read_text(encoding="utf-8")


def rows(call: Call, talk: str, own: OwnSet, day: str, missing: list[Missing]) -> Filled:
    """The first records from the talk: one call of the writer (surface `fill`), sent back once with what
    does not fit the set. Raises EngineError when no answer can be read."""
    if call.engine.simulated:
        return _kept(own)
    lines = talks.lines(talk)
    about = "\n\n".join(
        x for x in (f"Today is {day}.\n\n{talks.numbered(lines)}", _trade(missing), shape.told(own)) if x
    )
    raw = _asked(call, f"{about}\n\nPut in what is there.")
    if raw is None:
        raise EngineError("What was said could not be put into the page")
    first = _Reading(own, lines, missing).read(raw)
    if not first.wrong:
        return first.filled()
    again = _asked(
        call,
        f"{about}\n\nYou put this in:\n{json.dumps(raw, ensure_ascii=False)}\n\nSome of it does not fit:\n"
        + "\n".join(f"- {w}" for w in first.wrong)
        + "\n\nAnswer with the same kind of object that holds only the records and values that must change, "
        "each whole.",
    )
    if again is None:
        return first.filled()
    return _Reading(own, lines, missing).read(_laid(raw, again)).filled()


def _asked(call: Call, prompt: str) -> dict[str, Any] | None:
    for more in ("", "\n\nYour last answer could not be read. Answer with the JSON object only."):
        found = first_object(call.ask("writer", told(), prompt + more, "fill").text, "records")
        if isinstance(found, dict):
            return found
    return None


def _trade(missing: list[Missing]) -> str:
    from athena.pages import stand

    return stand.trade(missing)


def _laid(raw: dict[str, Any], change: dict[str, Any]) -> dict[str, Any]:
    """Her first answer with what she changed laid over it."""

    def ref(r: Any) -> tuple[str, str]:
        return (str(r.get("kind")), shape.key_of(r.get("key"))) if isinstance(r, dict) else ("", "")

    new = {ref(r): r for r in _many(change.get("records"))}
    records = [new.pop(ref(r), r) for r in _many(raw.get("records"))]
    return {
        "values": {**_dict(raw.get("values")), **_dict(change.get("values"))},
        "records": [*records, *new.values()],
    }


def _many(x: Any) -> list[Any]:
    return x if isinstance(x, list) else []


def _dict(x: Any) -> dict[str, Any]:
    return x if isinstance(x, dict) else {}


class _Reading:
    """Her answer taken apart: field by field, said or drafted, and what has no place."""

    def __init__(self, own: OwnSet, lines: list[talks.Line], missing: list[Missing]) -> None:
        self.own = own
        self.theirs = {x.at: x for x in lines if x.theirs}
        self.trades = {m["usual"].strip() for m in missing if m.get("usual")}
        self.wrong: list[str] = []
        self.told: list[PageRow] = []
        self.drafted: list[PageRow] = []
        self.held: list[PageRow] = []
        self.usual: dict[str, dict[str, str]] = {}
        self.places: dict[str, dict[str, str]] = {}

    def read(self, raw: dict[str, Any]) -> _Reading:
        there: dict[tuple[str, str], tuple[dict[str, Any], dict[str, Any]]] = {}
        for key, x in _dict(raw.get("values")).items():
            one = x if isinstance(x, dict) and "is" in x else {"is": x, "draft": True}
            says = {k: one[k] for k in ("from", "draft") if k in one}
            says["usual"] = {"value": one["usual"]} if one.get("usual") else {}
            there[("value", str(key))] = ({"value": one["is"]}, says)
        for r in _many(raw.get("records"))[:ROWS_MAX]:
            if not isinstance(r, dict) or not isinstance(r.get("fields"), dict):
                self.wrong.append("a record has a kind, a key and its fields")
                continue
            kind, key = str(r.get("kind") or ""), shape.key_of(r.get("key"))
            if not key:
                self.wrong.append(f"a record of {kind or 'no kind'} has no key")
            elif (kind, key) in there:
                self.wrong.append(f'"{kind}:{key}" stands there twice; the first is kept')
            else:
                there[(kind, key)] = (r["fields"], r)
        keys = {f"{kind}:{key}" for kind, key in there if shape.fields(self.own, kind, key)}
        for (kind, key), (held, says) in there.items():
            self._record(kind, key, held, says, keys)
        self._unheard(raw)
        return self

    def _unheard(self, raw: dict[str, Any]) -> None:
        """A day they named that stands in nothing she put in: a rhythm without its last day stays silent."""
        there = talks.days(json.dumps([raw.get("values"), raw.get("records")], ensure_ascii=False))
        for at, line in self.theirs.items():
            for day, said in talks.days(line.words).items():
                if day not in there:
                    self.wrong.append(
                        f'they named the day "{said}" ({at}), and it stands nowhere: put it into the record '
                        "it belongs to; when none can hold it, leave it"
                    )

    def _record(
        self, kind: str, key: str, held: dict[str, Any], says: dict[str, Any], keys: set[str]
    ) -> None:
        ref, specs = f"{kind}:{key}", shape.fields(self.own, kind, key)
        if not specs:
            self.wrong.append(f'there is no {"value" if kind == "value" else "kind"} for "{ref}"')
            return
        given, draft, usual = says.get("from"), says.get("draft"), _dict(says.get("usual"))
        hers = set(specs) if draft is True else {str(f) for f in _many(draft)}
        name = shape.named(self.own, kind, key, held)
        told: dict[str, Any] = {}
        drafts: dict[str, Any] = {}
        waits: dict[str, Any] = {}
        for f, raw in held.items():
            if f not in specs:
                self.wrong.append(f'{ref} has no field "{str(f)[:60]}"')
                continue
            v, why = shape.fits(specs[f], raw, keys)
            if why:
                self.wrong.append(f"{ref}, {why}")
            if v is None:
                continue
            line = self._line(given.get(f) if isinstance(given, dict) else given)
            grave = relied.rests(specs[f], v)
            stands = relied.state(specs[f], v, shape.kinds(self.own).get(kind))
            if f in hers or line is None:
                if not grave and not stands:  # what others rely on is nobody's to suppose
                    drafts[f] = v
                    if str(usual.get(f) or "").strip() in self.trades:
                        self.usual.setdefault(ref, {})[f] = str(usual[f]).strip()
                continue
            self.places.setdefault(ref, {})[f] = talks.place(line, name, specs[f]["label"], v)
            (waits if grave or stands else told)[f] = v
        called = shape.title(self.own, kind)
        if called in held and not told and not waits and called not in drafts:
            return  # a draft whose name could not stand is a line that says nothing
        for fields, into in ((told, self.told), (drafts, self.drafted), (waits, self.held)):
            if fields:
                into.append({"kind": kind, "key": key, "fields": fields})

    def _line(self, at: Any) -> talks.Line | None:
        """The line of theirs a place names; none for a line in which she speaks."""
        for one in at if isinstance(at, list) else [at]:
            found = self.theirs.get(str(one or "").strip("[] ").partition(".")[0])
            if found is not None:
                return found
        return None

    def filled(self) -> Filled:
        """What can be put in. What was told is written first, so it points only to what was told; a link to a
        draft is a draft with it, and one to nothing is left out."""
        while self._loose_ends():
            pass
        return Filled(
            self.told,
            self.drafted,
            self.usual,
            [],
            list(dict.fromkeys(self.wrong)),
            self.places,
            self.held,
        )

    def _loose_ends(self) -> bool:
        """Looks at every link once; whether one had to go."""
        said = {ref_of(r) for r in self.told}
        there = said | {ref_of(r) for r in self.drafted}
        moved = False
        for some, keys in ((self.told, said), (self.drafted, there), (self.held, there)):
            for row in list(some):
                specs = shape.fields(self.own, row["kind"], row["key"])
                for f in [f for f in row["fields"] if specs[f]["type"] in ("link", "links")]:
                    v, to = row["fields"][f], specs[f].get("kind")
                    if all(f"{to}:{x}" in keys for x in (v if isinstance(v, list) else [v])):
                        continue
                    moved = True
                    del row["fields"][f]
                    found = [x for x in (v if isinstance(v, list) else [v]) if f"{to}:{x}" in there]
                    if some is self.told and found:
                        self._draft(row, f, found if isinstance(v, list) else found[0])
                if not row["fields"]:
                    some.remove(row)
        return moved

    def _draft(self, row: PageRow, f: str, v: Any) -> None:
        mine = next((r for r in self.drafted if ref_of(r) == ref_of(row)), None)
        if mine is None:
            mine = {"kind": row["kind"], "key": row["key"], "fields": {}}
            self.drafted.append(mine)
        mine["fields"][f] = v


def ref_of(row: PageRow) -> str:
    return f"{row['kind']}:{row['key']}"


def _kept(own: OwnSet) -> Filled:
    """What the engine that asks nobody puts in: the kept project's own records, where the project keeps its
    kinds."""
    told_: list[PageRow] = []
    drafted: list[PageRow] = []
    for r in kept.case()["records"]:
        specs = shape.fields(own, r["kind"], r["key"])
        guessed = r.get("guessed", [])
        fields = {
            f: v for f, v in r["fields"].items() if f in specs and not shape.fits(specs[f], v, _all())[1]
        }
        for some, into in (
            ({f: v for f, v in fields.items() if f not in guessed}, told_),
            ({f: v for f, v in fields.items() if f in guessed}, drafted),
        ):
            if some:
                row: PageRow = {"kind": r["kind"], "key": r["key"], "fields": some}
                into.append(row)
    return Filled(told_, drafted)


def _all() -> set[str]:
    return {f"{r['kind']}:{r['key']}" for r in kept.case()["records"]}

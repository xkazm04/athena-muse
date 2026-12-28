"""An own record out of all its revisions: what it holds, where each field came from, and what it held before.

A row of the kind `own` is one revision under one line of what was done (`records.change`). Several under one
line are one step. A line that was taken back stands as a revision with the line's number below zero, and what
that line wrote is read no more, so a record that went back has the day and the place it had before."""

from __future__ import annotations

import json
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace
from sqlite3 import Row
from typing import Any, NamedTuple

from athena.clock import parse_iso
from athena.contracts import OWN_WAS_MAX, OwnBody, OwnSet, OwnSource, PageRecord, PageWas
from athena.report.compute import local_day

Ref = tuple[str, str]  # (kind, key)


class Step(NamedTuple):
    """A record as it stood from one line on."""

    change: int
    body: OwnBody
    origin: str
    written: str  # the day of this revision
    day: str  # the day its fields last changed, and the place of that change
    turn: int
    renewed: bool  # its fields changed here, or a value was told again


@dataclass(frozen=True)
class Kept:
    """One record: the key of its row, its first place among all others, and its steps, the oldest first."""

    row: str
    steps: tuple[Step, ...]

    @property
    def now(self) -> Step | None:
        """What it is now; None when it was taken out, or what made it was taken back."""
        return self.steps[-1] if self.steps and not self.steps[-1].body.get("gone") else None


def day_of(created: str) -> str:
    """The day a revision was written on, in the person's calendar."""
    when = parse_iso(created)
    return local_day(when).isoformat() if when else created[:10]


class Names:
    """What a kept key is called in the set as it stands: a kind or a field that was renamed is read under its
    new key, and one the set does not have is not read."""

    def __init__(self, own: OwnSet) -> None:
        self.kinds: dict[str, str] = {}
        self.fields: dict[str, dict[str, str]] = {"value": {"value": "value"}}
        for k in own["kinds"]:
            for old in k.get("was", []):
                self.kinds.setdefault(old, k["key"])
            names = {old: f["key"] for f in k["fields"] for old in f.get("was", [])}
            self.fields[k["key"]] = {**names, **{f["key"]: f["key"] for f in k["fields"]}}
        self.kinds.update({k["key"]: k["key"] for k in own["kinds"]}, value="value")
        self.values = {v["key"] for v in own["values"]}

    def ref(self, row: str) -> Ref | None:
        kind, _, key = row.partition(":")
        here = self.kinds.get(kind)
        return None if here is None or (here == "value" and key not in self.values) else (here, key)

    def body(self, kind: str, body: OwnBody) -> OwnBody:
        names = self.fields[kind]

        def named(held: Mapping[str, Any]) -> dict[str, Any]:
            return {names[f]: v for f, v in held.items() if f in names}

        out: OwnBody = {**body, "of": kind, "fields": named(body["fields"])}
        if "guessed" in body:
            out["guessed"] = [names[f] for f in body["guessed"] if f in names]
        if "usual" in body:
            out["usual"] = named(body["usual"])
        if "sources" in body:
            out["sources"] = named(body["sources"])
        if "was" in body:
            out["was"] = named(body["was"])
        return out


def origin_of(kind: str | None, ref: str | None) -> str:
    """An origin in one word, as `OwnSource` has it: "person", "model", "file:fil_..."."""
    return f"{kind}:{ref}" if ref else kind or "person"


def laid(steps: tuple[Step, ...], step: Step) -> tuple[Step, ...]:
    """The next revision on top of the others."""
    if step.change < 0:
        return tuple(s for s in steps if s.change != -step.change)
    last = steps[-1] if steps else None
    if last is not None and not last.body.get("gone") and not step.renewed:
        step = step._replace(day=last.day, turn=last.turn)
    if last is not None and last.change == step.change:
        steps = steps[:-1]
        if not last.body.get("gone"):
            step = step._replace(origin=last.origin, written=last.written)
        step = step._replace(renewed=step.renewed or last.renewed)
    return (*steps, step)


def _renewed(last: OwnBody | None, body: OwnBody) -> bool:
    if last is None or last.get("gone") or last["fields"] != body["fields"]:
        return True
    # The same total told once more is a new total; "that's right" to a guess is none.
    same = all(last.get(k) == body.get(k) for k in ("guessed", "asked"))
    return body["of"] == "value" and same


def read(rows: Iterable[Row], names: Names, day: str | None = None) -> dict[Ref, Kept]:
    """Every record there ever was, in the order they were first kept; `day`: without what came after it."""
    out: dict[Ref, Kept] = {}
    days: dict[str, str] = {}
    for r in rows:
        at, ref = r["created"], names.ref(r["key"])
        written = days.get(at) or days.setdefault(at, day_of(at))
        if ref is None or (day is not None and written > day):
            continue
        body, change = names.body(ref[0], json.loads(r["body"])), int(r["change"] or 0)
        out[ref] = written_over(
            out.get(ref) or Kept(r["key"], ()),
            change,
            body,
            origin_of(r["origin_kind"], r["origin_ref"]),
            written,
        )
    return out


def written_over(old: Kept, change: int, body: OwnBody, origin: str, day: str) -> Kept:
    """The record with one more revision."""
    new = _renewed(old.steps[-1].body if old.steps else None, body)
    return replace(old, steps=laid(old.steps, Step(change, body, origin, day, day, change, new)))


def _life(steps: tuple[Step, ...]) -> tuple[Step, ...]:
    """The steps since it was last put in: one that was taken out and put in again begins anew."""
    ends = [n for n, s in enumerate(steps) if s.body.get("gone")]
    return steps[ends[-1] + 1 :] if ends else steps


def source(kept: Kept) -> OwnSource:
    """Where the record came from first."""
    first = _life(kept.steps)[0]
    return {"origin": first.origin, "day": first.written}


def record(ref: Ref, kept: Kept, told: Iterable[int]) -> PageRecord:
    """The record as the page and its rules get it. `told`: the places at which a value was told, for of many
    steps those before each of them have to stay."""
    now = kept.steps[-1]
    first, body = source(kept), now.body
    out: PageRecord = {
        "kind": ref[0],
        "key": ref[1],
        "fields": body["fields"],
        "source": first,
        "changed": now.day,
        "turn": now.turn,
    }
    if body.get("guessed"):
        out["guessed"] = body["guessed"]
    if body.get("usual"):
        out["usual"] = body["usual"]
    if body.get("asked"):
        out["asked"] = body["asked"]
    elsewhere = {
        f: s
        for f, s in body.get("sources", {}).items()
        if (s["origin"] != first["origin"] or "at" in s) and f in body["fields"]
    }
    if elsewhere:
        out["sources"] = elsewhere
    was = _was(kept, told)
    if was:
        out["was"] = was
    return out


def _was(kept: Kept, told: Iterable[int]) -> list[PageWas]:
    life = _life(kept.steps)
    steps: list[Step] = []
    for s in life:  # a step that changed no field is no past
        if steps and not s.renewed:
            continue
        steps.append(s)
    before: list[PageWas] = [{"day": s.day, "turn": s.turn, "fields": s.body["fields"]} for s in steps[:-1]]
    unnamed = life[0].body.get("was")
    if unnamed is not None:
        before.insert(0, {"day": life[0].day, "turn": life[0].turn - 1, "fields": unnamed})
    if len(before) <= OWN_WAS_MAX:
        return before
    marks = sorted(set(told))
    needed = {0}
    for mark in marks:  # how it stood when a total was told
        held = [n for n, w in enumerate(before) if w["turn"] <= mark]
        if held:
            needed.add(held[-1])
    newest = [n for n in range(len(before) - 1, -1, -1) if n not in needed]
    stay = {*sorted(needed)[-OWN_WAS_MAX:], *newest[: max(0, OWN_WAS_MAX - len(needed))]}
    return [w for n, w in enumerate(before) if n in stay]

"""The set a project keeps - its kinds, values, figures, lists and readings - in its tables, and what a
changed one may not lose. Adding is free; what would drop something that is kept is refused with the number
of records."""

from __future__ import annotations

import json
from collections.abc import Mapping
from typing import Any, cast

from athena import clock
from athena.codes import said
from athena.contracts import OwnField, OwnFigure, OwnFreeDays, OwnKind, OwnList, OwnReading, OwnSet, OwnValue
from athena.errors import ApiError
from athena.own import rules
from athena.own.past import Kept, Ref, day_of
from athena.store import Store, readable

TABLES = {"kinds": "own_kinds", "values": "own_values", "figures": "own_figures", "lists": "own_lists"}


def of(store: Store, space_id: str, language: str) -> OwnSet:
    """The set as it stands; an empty one of revision 0 before there is any."""
    for head, parts in _rows(store, [space_id]):
        return _made(head, parts)
    return {"rev": 0, "language": language, "kinds": [], "values": [], "figures": [], "lists": []}


def several(store: Store, spaces: list[str]) -> dict[str, OwnSet]:
    """The sets of these projects, in reads whose number does not grow with them. One that cannot be read is
    left out and logged."""
    found = readable("a project's own set", _rows(store, spaces), lambda r: (r[0]["space_id"], _made(*r)))
    return dict(found)


def _rows(store: Store, spaces: list[str]) -> list[tuple[Any, dict[str, list[Any]]]]:
    some, among = json.dumps(spaces), "space_id IN (SELECT value FROM json_each(?))"
    parts: dict[str, dict[str, list[Any]]] = {}
    with store.still():
        heads = store.query(f"SELECT * FROM own_sets WHERE {among}", (some,))
        for what, table in TABLES.items():
            for r in store.query(f"SELECT * FROM {table} WHERE {among} ORDER BY rowid", (some,)):
                parts.setdefault(r["space_id"], {}).setdefault(what, []).append(r)
    return [(h, parts.get(h["space_id"], {})) for h in heads]


def _made(head: Any, rows: dict[str, list[Any]]) -> OwnSet:
    parts = {what: rows.get(what, []) for what in TABLES}
    specs = {what: [json.loads(r["spec"]) for r in rows] for what, rows in parts.items()}
    for figure, row in zip(specs["figures"], parts["figures"], strict=True):
        if row["signed"]:
            figure["signed"] = row["signed"]
    out: OwnSet = {
        "rev": int(head["rev"]),
        "language": str(head["language"]),
        "kinds": cast(list[OwnKind], specs["kinds"]),
        "values": cast(list[OwnValue], specs["values"]),
        "figures": cast(list[OwnFigure], specs["figures"]),
        "lists": cast(list[OwnList | OwnFreeDays], specs["lists"]),
    }
    if head["region"]:
        out["region"] = str(head["region"])
    readings: list[OwnReading] = json.loads(head["readings"])
    if readings:
        out["readings"] = readings
    return out


def keep(store: Store, space_id: str, new: OwnSet) -> None:
    """Writes the set whole, in its order; a kind keeps the day it was first there."""
    today = day_of(clock.iso(clock.now()))
    with store.tx() as db:
        old = {
            r["key"]: (r["since"], r["retired"])
            for r in db.execute("SELECT key, since, retired FROM own_kinds WHERE space_id = ?", (space_id,))
        }
        for table in TABLES.values():
            db.execute(f"DELETE FROM {table} WHERE space_id = ?", (space_id,))
        db.execute(
            "INSERT INTO own_sets(space_id, rev, language, region, readings) VALUES (?,?,?,?,?) ON CONFLICT"
            "(space_id) DO UPDATE SET rev = excluded.rev, language = excluded.language,"
            " region = excluded.region, readings = excluded.readings",
            (space_id, new["rev"], new["language"], new.get("region"), _json(new.get("readings", []))),
        )
        for k in new["kinds"]:
            names = [k["key"], *k.get("was", [])]
            since, retired = next((old[n] for n in names if n in old), (today, None))
            db.execute(
                "INSERT INTO own_kinds(space_id, key, spec, since, retired) VALUES (?,?,?,?,?)",
                (space_id, k["key"], _json(k), since, (retired or today) if k.get("retired") else None),
            )
        for f in new["figures"]:
            spec = {x: v for x, v in f.items() if x != "signed"}
            db.execute(
                "INSERT INTO own_figures(space_id, key, spec, signed) VALUES (?,?,?,?)",
                (space_id, f["key"], _json(spec), f.get("signed")),
            )
        for table, xs in (("own_values", new["values"]), ("own_lists", new["lists"])):
            for x in cast(list[Any], xs):
                db.execute(
                    f"INSERT INTO {table}(space_id, key, spec) VALUES (?,?,?)", (space_id, x["key"], _json(x))
                )


def _json(x: Any) -> str:
    return json.dumps(x, ensure_ascii=False)


# --- from one set to the next -------------------------------------------------------------------------


def _was(new: Any, older: list[str], taken: set[str]) -> None:
    names = [*new.get("was", []), *(o for o in older if o not in new.get("was", []))]
    names = [n for n in names if n != new["key"] and n not in taken]
    if names:
        new["was"] = names


def _after(xs: list[Any], was: str) -> Any:
    """What a kind or a field is in the other set: of the same key, or renamed."""
    return next((x for x in xs if x["key"] == was), None) or next(
        (x for x in xs if was in x.get("was", [])), None
    )


def _before(xs: list[Any], new: Any) -> Any:
    """What a kind or a field was in the set before; going back to an older set, what it was renamed to."""
    names = [new["key"], *new.get("was", [])]
    return next((x for n in names for x in xs if x["key"] == n), None) or next(
        (x for x in xs if new["key"] in x.get("was", [])), None
    )


def follow(old: OwnSet, new: OwnSet) -> OwnSet:
    """The new set, a copy, that also reads what was kept under every name the old one knew, and whose
    changed sentences are signed no longer."""
    out: OwnSet = json.loads(_json(new))
    kinds = {k["key"] for k in out["kinds"]}
    for k in out["kinds"]:
        was = _before(cast(list[Any], old["kinds"]), k)
        if was is None:
            continue
        _was(k, [was["key"], *was.get("was", [])], kinds)
        fields = {f["key"] for f in k["fields"]}
        for f in k["fields"]:
            held = _before(was["fields"], f)
            if held is not None:
                _was(f, [held["key"], *held.get("was", [])], fields)
    signed = {f["key"]: f for f in old["figures"]}
    for figure in out["figures"]:
        _unsigned(signed.get(figure["key"]), figure, ("says", "rule", "unit"))
    read = {r["word"]: r for r in old.get("readings", [])}
    for reading in out.get("readings", []):
        _unsigned(read.get(reading["word"]), reading, ("read", "changes"))
    return out


def _unsigned(old: Mapping[str, Any] | None, new: Any, what: tuple[str, ...]) -> None:
    """A signature carried over to other words, or to another rule, is none."""
    if old and old.get("signed") == new.get("signed") and any(old.get(w) != new.get(w) for w in what):
        new.pop("signed", None)


def losses(old: OwnSet, new: OwnSet, kept: Mapping[Ref, Kept]) -> list[tuple[str, str, int]]:
    """What a new set would lose: ("kind", "field" or "value", its name, how many records hold something in it
    that the new set has no place for)."""
    live = {ref: k.now for ref, k in kept.items() if k.now is not None}
    keys = {f"{kind}:{key}" for kind, key in live}
    out: list[tuple[str, str, int]] = []
    values = {v["key"]: v for v in new["values"]}
    for v in old["values"]:
        now = live.get(("value", v["key"]))
        told = None if now is None else now.body["fields"].get("value")
        here = values.get(v["key"])
        if not rules.empty(told) and (here is None or _lost(v, here, told, keys)):
            out.append(("value", v["label"], 1))
    for k in old["kinds"]:
        mine = [s.body["fields"] for (kind, _), s in live.items() if kind == k["key"] and s is not None]
        there = _after(cast(list[Any], new["kinds"]), k["key"])
        if not mine or there is None:
            if mine:
                out.append(("kind", k["plural"], len(mine)))
            continue
        for f in k["fields"]:
            field: OwnField | None = _after(there["fields"], f["key"])
            held = [x[f["key"]] for x in mine if not rules.empty(x.get(f["key"]))]
            gone = held if field is None else [v for v in held if _lost(f, field, v, keys)]
            if gone:
                out.append(("field", f["label"], len(gone)))
    return out


def _lost(old: Mapping[str, Any], new: Mapping[str, Any], v: Any, keys: set[str]) -> bool:
    """Whether a value that fitted the field as it was does not fit it as it will be."""
    if old["type"] in ("link", "links") and new["type"] == old["type"]:
        return False  # where it points stays; the kind it points to may only be called something else
    return not rules.misfit(old, v, keys) and bool(rules.misfit(new, v, keys))


def refuse(lost: list[tuple[str, str, int]]) -> None:
    for what, name, n in lost:
        words = (
            said("own.holds.value", name=name)
            if what == "value"
            else said(f"own.holds.{what}", name=name, n=n)
        )
        raise ApiError("bad_request", words, 409)


def retired(old: OwnSet, new: OwnSet, kept: Mapping[Ref, Kept]) -> OwnSet:
    """An older set, going back to it: what came since and holds something stays, shown nowhere."""
    out: OwnSet = json.loads(_json(new))
    lost = {(what, name) for what, name, _ in losses(old, out, kept)}
    held = {v["key"] for v in out["values"]}
    out["values"] += [v for v in old["values"] if ("value", v["label"]) in lost and v["key"] not in held]
    for k in old["kinds"]:
        there = _after(cast(list[Any], out["kinds"]), k["key"])
        if there is None:
            if ("kind", k["plural"]) in lost:
                out["kinds"].append({**k, "retired": True})
            continue
        for f in k["fields"]:
            if _after(there["fields"], f["key"]) is None and ("field", f["label"]) in lost:
                there["fields"].append({**f, "retired": True})
    return out


# --- what stood before a line --------------------------------------------------------------------------


def stood_before(store: Store, space_id: str, line: int, old: OwnSet) -> None:
    """Keeps the set a line changed beside what else stood before that line, for one Undo."""
    with store.tx() as db:
        row = db.execute(
            "SELECT before FROM page_changes WHERE space_id = ? AND n = ?", (space_id, line)
        ).fetchone()
        if row is None:
            return
        before = json.loads(row["before"]) if row["before"] else {}
        before.setdefault("own", old)
        db.execute(
            "UPDATE page_changes SET before = ? WHERE space_id = ? AND n = ?", (_json(before), space_id, line)
        )


def before(store: Store, space_id: str, line: int) -> OwnSet | None:
    """The set as it stood before that line; None when the line did not change it."""
    rows = store.query("SELECT before FROM page_changes WHERE space_id = ? AND n = ?", (space_id, line))
    held = json.loads(rows[0]["before"]) if rows and rows[0]["before"] else {}
    return cast(OwnSet, held["own"]) if "own" in held else None


# --- for readers that count rows -----------------------------------------------------------------------


def has(store: Store, space_id: str) -> bool:
    """Whether the project keeps anything of its own. Asked by a turn, so it reads one row and no more."""
    return bool(store.query("SELECT 1 FROM own_sets WHERE space_id = ?", (space_id,)))

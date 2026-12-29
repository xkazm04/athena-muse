"""What a project keeps of its own, in words, for every reader that is not its page: her conversation, another
program, a delivery, a growth. Numbers come from `own/figures.py`, so nobody counts a second time. Nothing
here runs in a project without kinds of its own (`sets.has`)."""

from __future__ import annotations

import json
import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from athena import clock
from athena.contracts import HostBlock, HostFigure, OwnFigureValue, OwnListed, OwnSet, PageRecord
from athena.own import figures, kinds, sets, spoken
from athena.own.past import day_of

if TYPE_CHECKING:
    from athena.app import Daemon


@dataclass(frozen=True)
class Held:
    """The set, its records, and its figures and lists today."""

    own: OwnSet
    records: list[PageRecord]
    figures: list[OwnFigureValue]
    lists: list[OwnListed]
    answer: str = ""  # the key of the figure or list that answers the page's question
    named: Mapping[str, str] = field(default_factory=dict)  # "kind:key" -> what the record is called


def held(daemon: Daemon, space_id: str) -> Held | None:
    """None in a project that keeps no kinds of its own."""
    if not sets.has(daemon.store, space_id):
        return None
    today = day_of(clock.iso(clock.now()))
    own, records = kinds.of(daemon, space_id), kinds.records(daemon, space_id)
    return Held(
        own,
        records,
        figures.figures(own, records, today),
        figures.lists(own, records, today),
        _answer(daemon, space_id),
        _named(own, records),
    )


def _answer(daemon: Daemon, space_id: str) -> str:
    rows = daemon.store.query(
        "SELECT promise FROM pages WHERE space_id = ? AND used = 1 ORDER BY n DESC LIMIT 1", (space_id,)
    )
    return str(json.loads(rows[0]["promise"]).get("answer", "")) if rows else ""


def _named(own: OwnSet, records: list[PageRecord]) -> dict[str, str]:
    """A record is called by its title; one whose title is a link, by the record it points to."""
    titles = {k["key"]: (k["title"], {f["key"]: f for f in k["fields"]}) for k in own["kinds"]}
    by = {f"{r['kind']}:{r['key']}": r for r in records}

    def name(ref: str, seen: int = 0) -> str:
        record = by.get(ref)
        if record is None or record["kind"] not in titles:
            return ref.partition(":")[2]
        title, fields = titles[record["kind"]]
        v, f = record["fields"].get(title), fields.get(title)
        if v and f and f["type"] == "link" and seen < 3:
            return name(f"{f.get('kind', '')}:{v}", seen + 1)
        return said(v) or record["key"]

    return {ref: name(ref) for ref in by}


def said(v: Any) -> str:
    """A value in plain words."""
    if v is None or v == "":
        return ""
    if isinstance(v, bool):
        return "yes" if v else "no"
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() else f"{v:.2f}".rstrip("0").rstrip(".")
    if isinstance(v, list):
        return ", ".join(said(x) for x in v)
    return " ".join(str(v).split())


def counts(h: Held) -> list[tuple[str, int]]:
    """How many there are of each kind shown, by its plural."""
    return [
        (k["plural"], sum(1 for r in h.records if r["kind"] == k["key"]))
        for k in h.own["kinds"]
        if not k.get("retired")
    ]


def _plus(n: Any) -> Any:
    """A number without its minus: the sentence for less than none says so itself."""
    return abs(n) if isinstance(n, int | float) and not isinstance(n, bool) else n


#: What a currency is called where a sentence names it itself, by how the word begins.
_CURRENCY = re.compile(
    r"\{n\}\s*(?:[€$£¥]|(?-i:[A-Z]{3})\b|(?:euro|dollar|pound|dinar|dirham|franc|frank|koru|crown|krone|shekel|lira|riyal|rial"
    r"|yen|zlot|pfund|liber|دينار|دنانير|دينارا|يورو|دولار|جنيه|درهم|دراهم|ريال|ليرة|ليرات|شيكل)\w*)",
    re.I,
)


def _once(words: str, key: str, value: Any, as_said: Callable[[str, object], str]) -> str:
    """The signed sentence with its sum: the currency stands there once, where the sentence names it too."""
    return words.replace("{n}", said(value) if _CURRENCY.search(words) else as_said(key, value))


def _state(words: str, n: Any) -> str:
    """The sentence that is true now, its number in it."""
    return words.replace("{n}", said(_plus(n)))


def _number(f: OwnFigureValue) -> Any:
    """The number as it is said; the exact one only where nothing shorter holds."""
    return f["said"]["n"] if "said" in f else f.get("value")


def _why(f: OwnFigureValue) -> str:
    from athena.codes import english

    return f["why"] if "why" in f else english(f["why_code"]) if "why_code" in f else "Not known yet."


def blocks(h: Held) -> list[HostBlock]:
    """Each figure and each list as a part of a report: the number, the sentence it stands for, what it leaves
    out, and who is on the list."""
    out: list[HostBlock] = []
    for spec in h.own["figures"]:
        unit = {"unit": spec["unit"]} if spec.get("unit") else {}
        numbers: list[HostFigure] = []
        rows = [spec["says"]]
        for f in h.figures:
            if f["key"] != spec["key"]:
                continue
            of, value = f.get("of"), _number(f)
            about = {"about": f["said"]["about"]} if f.get("said", {}).get("about") else {}
            label = h.named.get(_target(h, f), of) if of else ""
            if isinstance(value, int | float) and not isinstance(value, bool):
                numbers.append({"label": label or "", **about, "value": value, **unit})  # type: ignore[typeddict-item]
            else:
                rows.append(f"{label}: {said(value) or _why(f)}" if label else said(value) or _why(f))
            if "in_words" in f:
                rows.append(_state(f["in_words"], value))
            if f["missing"] and value is not None:
                rows.append(f"{label + ': ' if label else ''}{f['missing']} not known and left out")
        out.append(_block(f"own-{spec['key']}", "stat" if len(numbers) == 1 else "list", spec, numbers, rows))
    for x, now in zip(h.own["lists"], h.lists, strict=True):
        there = now["days"] if "days" in now else [h.named.get(r, r) for r in now["records"]]
        rows = [_state(now["in_words"], len(there))] if "in_words" in now else []
        count: list[HostFigure] = [{"label": "On it", "value": len(there)}]
        out.append(_block(f"own-list-{x['key']}", "list", x, count, [*rows, *there]))
    return out


def _target(h: Held, f: OwnFigureValue) -> str:
    """The record a figure is for: it makes one for each of a kind, and knows only the key."""
    refs = [ref for ref in h.named if ref.partition(":")[2] == f.get("of")]
    return next((r for r in refs if r in f["records"]), refs[0] if refs else "")


def _block(ref: str, kind: Any, spec: Any, numbers: list[HostFigure], rows: list[str]) -> HostBlock:
    return {"id": ref, "kind": kind, "title": spec["label"], "figures": numbers, "rows": rows, "more": 0}


def filled(
    sentence: str, now: list[OwnFigureValue], records: Sequence[PageRecord] = (), own: OwnSet | None = None
) -> str:
    """A sentence of hers with the numbers in it, where no window puts them in ("{left} left to do",
    "{value:rate} an hour"). With `own` a sum of money has its currency behind it. "{in_words:left}" is the
    figure's own sentence, the one the person signed for how it stands."""
    money = {x["key"]: x.get("unit", "") for x in own["figures"]} if own else {}
    money |= {f"value:{v['key']}": v.get("unit", "") for v in own["values"]} if own else {}

    def as_said(key: str, value: object) -> str:
        unit = money.get(key, "")
        return (
            f"{said(value)} {unit}" if value is not None and re.fullmatch("[A-Z]{3}", unit) else said(value)
        )

    language = own.get("language", "") if own else ""
    for f in now:  # the word for "about" goes before a bare number, once
        if "said" in f:
            near = f["said"]
            sentence = spoken.put(sentence, f["id"], said(near["n"]), bool(near["about"]), language)
    by = {f["id"]: as_said(f["key"], f.get("value")) or "not known" for f in now}
    by |= {
        f"in_words:{f['id']}": _once(f["in_words"], f["key"], _plus(_number(f)), as_said)
        if f.get("in_words")
        else by[f["id"]]
        for f in now
    }
    by |= {
        (key := f"value:{r['key']}"): as_said(key, r["fields"].get("value"))
        for r in records
        if r["kind"] == "value"
    }
    return re.sub(r"\{([^{}\s]+)\}", lambda m: by.get(m[1], m[0]), sentence)


def lines(h: Held) -> list[str]:
    """The same in plain lines."""
    out = []
    for b in blocks(h):
        out += ["", f"{b['title']}:"]
        for f in b["figures"]:
            number = f"{f.get('about', '')}{said(f['value'])} {f.get('unit', '')}".strip()
            out.append(f"- {f['label']}: {number}" if f["label"] else f"- {number}")
        out += [f"- {r}" for r in b["rows"]]
    return out


def answer(h: Held) -> tuple[str, float, str, int, str] | None:
    """(its label, the number as it is said, its unit, how many records are behind it, what goes before a
    number that is not exact) of the figure or list that answers the page's question; without a page the first
    figure that is known. None when none is a number."""
    found: list[tuple[str, tuple[str, float, str, int, str]]] = []
    for spec in h.own["figures"]:
        f = next((x for x in h.figures if x["id"] == spec["key"]), None)
        v = _number(f) if f else None
        if f and isinstance(v, int | float) and not isinstance(v, bool):
            about = f["said"]["about"] if "said" in f else ""
            found.append((spec["key"], (spec["label"], v, spec.get("unit", ""), len(f["records"]), about)))
    for x, now in zip(h.own["lists"], h.lists, strict=True):
        if x["key"] == h.answer:
            n = len(now.get("days", now["records"]))
            found.append((x["key"], (x["label"], n, "", len(now["records"]), "")))
    if not found:
        return None
    return dict(reversed(found)).get(h.answer) or found[0][1]


def record_lines(h: Held, key: str | None = None) -> list[str]:
    """Each record and value as she reads it: called by its name, by its fields' labels, and saying what
    nobody told. A retired field is shown nowhere."""
    out = []
    values = {v["key"]: v for v in h.own["values"]}
    specs = {k["key"]: k for k in h.own["kinds"] if not k.get("retired")}
    for r in h.records:
        if key is not None and r["key"] != key:
            continue
        drafts = r.get("guessed", [])
        if r["kind"] == "value":
            v = values[r["key"]]
            draft = " (nobody told her this)" if drafts else ""
            unit = f" {v['unit']}" if v.get("unit") else ""
            out.append(f"{v['label']}: {said(r['fields'].get('value'))}{unit}{draft}")
            continue
        k = specs.get(r["kind"])
        if k is None:
            continue
        parts = []
        for f in k["fields"]:
            if f.get("retired") or f["key"] == k["title"] or f["key"] not in r["fields"]:
                continue
            v2 = r["fields"][f["key"]]
            if f["type"] in ("link", "links"):
                refs = v2 if isinstance(v2, list) else [v2]
                v2 = [h.named.get(f"{f.get('kind', '')}:{x}", x) for x in refs]
            unit = f" {f['unit']}" if f.get("unit") else ""
            draft = " (nobody told her this)" if f["key"] in drafts else ""
            parts.append(f"{f['label']}: {said(v2)}{unit}{draft}")
        name = h.named[f"{r['kind']}:{r['key']}"]
        out.append(
            f"{k['name']} {name} ({r['key']}), {r['changed']}" + (": " + "; ".join(parts) if parts else "")
        )
    return out

"""What she would change while the person wants to be asked first: laid out in parts, each taken or left by
itself, and written only then. What was left is not laid out again for the same words."""

from __future__ import annotations

import json
from collections.abc import Mapping, Sequence
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.codes import said
from athena.contracts import (
    OwnSet,
    PagePart,
    PagePartField,
    PageProposal,
    PageProposalBody,
    PageRecord,
    PageRow,
    PageSaid,
)
from athena.errors import ApiError
from athena.fill import shape
from athena.own import rules
from athena.pages import box, compose, laying, versions, wish
from athena.pages.laying import Base, Laid, Plan, ref_of

if TYPE_CHECKING:
    from athena.app import Daemon

#: What a part would write is kept beside it: `told` and `drafts` rows, `remove`, `stand` with the revision
#: it was made for, and `before`: what the fields held when it was laid out.
Raw = dict[str, Any]


def same_words(words: str) -> str:
    return " ".join(words.casefold().split()).strip(" .!?")


def lay_out(
    daemon: Daemon,
    space_id: str,
    now: Base,
    plan: Plan,
    after: Laid,
    words: str,
    sentence: str,
    of: Sequence[int] = (),
) -> PageProposal | None:
    """Shows the plan in parts in place of what waited before. None when all of it was left for the same
    words already, or stands so. `of`: the entries it was carried on from."""
    html = versions.html(daemon, space_id, now.page) if now.page else ""
    parts, raws = _parts(now, plan, after, html)
    with daemon.store.tx():
        held = box.get(daemon, space_id)
        left = {x["sign"] for x in held.body["left"] if x["words"] == same_words(words)}
        gone = {p["id"] for p in parts if _sign(p, raws[p["id"]]) in left}
        parts = _standing(parts, gone)
        if not parts:
            return None
        shown: PageProposal = {
            "id": clock.mint("prp_"),
            "day": laying.today(),
            "words": words,
            "say": sentence,
            "parts": parts,
        }
        held.body["waits"] = {"shown": shown, "parts": {p["id"]: raws[p["id"]] for p in parts}}
        if of:
            held.body["waits"]["of"] = list(of)
        box.put(daemon, space_id, held)
    return shown


def _standing(parts: list[PagePart], gone: set[str]) -> list[PagePart]:
    """The parts without those, and without what cannot stand when they are not there."""
    while True:
        more = {p["id"] for p in parts if p["id"] in gone or gone & set(p.get("needs", []))}
        if more <= gone:
            return [p for p in parts if p["id"] not in gone]
        gone = gone | more


def _sign(part: PagePart, raw: Raw) -> str:
    """What a part would do, as it is told to her and compared: by what it changes and to what. Of a look its
    choices: another one may well have the same name."""
    to = ", ".join(f"{f['label']}: {f.get('after', '-')}" for f in part.get("fields", []))
    more = "; ".join(part.get("lines", []))
    look = raw["page"].get("theme") if "page" in raw else None
    if look is not None:
        more += f" {json.dumps(look, ensure_ascii=False) if look else 'the look of the window'}"
    return f"{part['does']} {part.get('of', '')} {part['name']} {to}{more}".strip()


def _parts(now: Base, plan: Plan, after: Laid, html: str) -> tuple[list[PagePart], dict[str, Raw]]:
    parts: list[PagePart] = []
    raws: dict[str, Raw] = {}

    def add(part: PagePart, raw: Raw) -> None:
        part["id"] = f"p{len(parts) + 1}"
        parts.append(part)
        raws[part["id"]] = raw

    if plan.stand is not None:
        add(
            {"id": "", "does": "stand", "name": "", "lines": _new(now.own, after.own)},
            {"stand": plan.stand, "rev": now.own["rev"]},
        )
    base = parts[0]["id"] if parts else ""
    names = laying._names(after.own, [*now.records, *after.records])
    there = now.by
    rows: dict[str, dict[str, PageRow]] = {}
    for sort, some in (("told", plan.told), ("drafts", plan.drafts)):
        for row in some:
            rows.setdefault(ref_of(row), {})[sort] = row
    fresh = {ref for ref in rows if ref not in there}
    made: dict[str, str] = {}
    points: dict[str, set[str]] = {}
    for ref in sorted(rows, key=lambda r: r not in fresh):
        kind, _, key = ref.partition(":")
        old, spec = there.get(ref), shape.fields(after.own, kind, key)
        fields: list[PagePartField] = []
        before: dict[str, Any] = {}
        for sort, row in rows[ref].items():
            for f in (*row.get("fields", {}), *row.get("empty", [])):
                held = old["fields"].get(f) if old else None
                before[f] = held
                one = cast(PagePartField, {"label": spec[f]["label"], "type": spec[f]["type"]})
                if spec[f].get("unit"):
                    one["unit"] = spec[f]["unit"]
                to = row.get("fields", {}).get(f)
                if not rules.empty(held):
                    one["before"] = _called(spec[f], held, names)
                if not rules.empty(to):
                    one["after"] = _called(spec[f], to, names)
                if sort == "drafts":
                    one["draft"] = True
                fields.append(one)
                points.setdefault(ref, set()).update(_links(spec[f], to) & fresh)
        first: PageRow = next(iter(rows[ref].values()))
        part: PagePart = {
            "id": "",
            "does": "change" if old or kind == "value" else "new",
            "of": ref,
            "name": names.get(ref) or laying.named(after.own, there, first)
            if kind != "value"
            else laying.named(after.own, there, first),
            "fields": fields,
        }
        if base and _is_new(now.own, kind, key, before):
            part["needs"] = [base]
        add(part, {**rows[ref], "before": before})
        made[ref] = part["id"]
    for ref, others in points.items():
        needs = [made[o] for o in sorted(others) if o != ref]
        if needs:
            part = next(p for p in parts if p["id"] == made[ref])
            part["needs"] = [*part.get("needs", []), *needs]
    if plan.page is not None:
        new, part = plan.page, cast(PagePart, {"id": "", "does": "page", "name": ""})
        if new.theme:  # a look is called by its name; one that comes with other changes stands under them
            if new.html == html:
                part["name"] = new.theme["name"]
            else:
                part["lines"] = [new.theme["name"]]
        if base:
            part["needs"] = [base]
        kept = {"html": new.html, "promise": new.promise, "n": new.n, "shows": new.shows, "theme": new.theme}
        add(part, {"page": kept})
    for ref in plan.remove:
        add(
            {"id": "", "does": "out", "of": ref, "name": names.get(ref, "")},
            {"remove": ref, "turn": there[ref]["turn"]},
        )
    return parts, raws


def _is_new(own: OwnSet, kind: str, key: str, fields: Mapping[str, Any]) -> bool:
    spec = shape.fields(own, kind, key)
    return any(f not in spec for f in fields)


def _links(spec: Mapping[str, Any], v: Any) -> set[str]:
    if spec["type"] not in ("link", "links") or rules.empty(v):
        return set()
    return {f"{spec.get('kind', '')}:{x}" for x in (v if isinstance(v, list) else [v])}


def _called(spec: Mapping[str, Any], v: Any, names: Mapping[str, str]) -> Any:
    if spec["type"] == "link":
        return names.get(f"{spec.get('kind', '')}:{v}", v)
    if spec["type"] == "links":
        return [names.get(f"{spec.get('kind', '')}:{x}", x) for x in v]
    return v


def _new(old: OwnSet, new: OwnSet) -> list[str]:
    """What is new to keep or to count, in the project's own words."""
    out: list[str] = []
    kinds = {k["key"]: k for k in old["kinds"]}
    for k in new["kinds"]:
        was = kinds.get(k["key"])
        had = {f["key"] for f in was["fields"]} if was else set()
        more = [f["label"] for f in k["fields"] if f["key"] not in had]
        if was is None or more:
            out.append(f"{k['plural']}: {', '.join(more)}")
    values = {v["key"] for v in old["values"]}
    out += [v["label"] for v in new["values"] if v["key"] not in values]
    figures = {f["key"]: f for f in old["figures"]}
    out += [f["says"] for f in new["figures"] if _said(figures.get(f["key"])) != _said(f)]
    lists = {x["key"]: x for x in old["lists"]}
    out += [x["label"] for x in new["lists"] if lists.get(x["key"]) != x]
    return out


def _said(figure: Any) -> str:
    return json.dumps([figure.get(k) for k in ("says", "rule", "unit")], sort_keys=True) if figure else ""


# --- the person's yes and no -----------------------------------------------------------------------------


def answered(daemon: Daemon, space_id: str, body: PageProposalBody) -> PageSaid:
    """Writes the parts that were taken as one line, puts away those that were left, and answers what still
    waits. A part whose record changed since goes by itself: what stands there now is the person's."""
    with box.one(daemon, space_id), daemon.records.batch(), daemon.store.tx():
        held = box.get(daemon, space_id)
        waits = held.body.get("waits")
        if waits is None or waits["shown"]["id"] != body["id"]:
            raise ApiError("unknown_ref", said("own.say.over"), 409)
        shown, raws, of = waits["shown"], waits["parts"], waits.get("of", [])
        if laying.undone(daemon, space_id, of):  # the entry it was carried on from was taken back
            body = {"id": body["id"], "take": [], "leave": []}
        every = {p["id"]: p for p in shown["parts"]}
        if not set(body["take"]) | set(body["leave"]) <= set(every):
            raise ApiError("bad_request", "take and leave name parts of what waits")
        left = set(body["leave"]) if body["take"] or body["leave"] else set(every)
        kept_ids = {p["id"] for p in _standing(shown["parts"], set(left))}
        left = set(every) - kept_ids
        take = _with_needs(every, set(body["take"]) - left)
        for one in sorted(left):
            sign = _sign(every[one], raws[one])
            held.body["left"].append({"words": same_words(shown["words"]), "sign": sign})
        now = laying.base(daemon, space_id)
        take = {i for i in take if _stands(raws[i], now)}
        out = _write(daemon, space_id, shown, [raws[i] for i in every if i in take], now, of)
        after = laying.base(daemon, space_id)
        rest = [p for p in shown["parts"] if p["id"] in kept_ids - take and _stands(raws[p["id"]], after)]
        rest = [_freed(p, take) for p in rest]
        here = {p["id"] for p in rest}
        rest = _standing(rest, {n for p in rest for n in p.get("needs", []) if n not in here})
        if rest:
            new: PageProposal = {**shown, "parts": rest}
            held.body["waits"] = {"shown": new, "parts": {p["id"]: raws[p["id"]] for p in rest}}
            out["proposal"] = new
        else:
            held.body.pop("waits", None)
        box.put(daemon, space_id, held)
    return out


def _with_needs(every: Mapping[str, PagePart], take: set[str]) -> set[str]:
    while True:
        more = take | {n for i in take for n in every[i].get("needs", []) if n in every}
        if more == take:
            return take
        take = more


def _freed(part: PagePart, taken: set[str]) -> PagePart:
    out: PagePart = {**part}
    needs = [n for n in part.get("needs", []) if n not in taken]
    out.pop("needs", None)
    if needs:
        out["needs"] = needs
    return out


def _stands(raw: Raw, now: Base) -> bool:
    """Whether everything a part was laid out against is still as it was."""
    if "stand" in raw:
        return bool(raw["rev"] == now.own["rev"])
    if "page" in raw:
        return bool(raw["page"]["n"] == now.page)
    there = now.by
    if "remove" in raw:
        old = there.get(raw["remove"])
        return old is not None and old["turn"] == raw["turn"]
    ref = ref_of(raw.get("told") or raw["drafts"])
    fields = there[ref]["fields"] if ref in there else {}
    return all(v == fields.get(f) for f, v in raw["before"].items())


def _write(
    daemon: Daemon, space_id: str, shown: PageProposal, raws: Sequence[Raw], now: Base, of: Sequence[int]
) -> PageSaid:
    from athena.pages import change

    plan = Plan(
        told=[r["told"] for r in raws if "told" in r],
        drafts=[r["drafts"] for r in raws if "drafts" in r],
        remove=[r["remove"] for r in raws if "remove" in r],
        stand=next((r["stand"] for r in raws if "stand" in r), None),
        page=next((wish.Changed(**r["page"]) for r in raws if "page" in r), None),
    )
    page = 0
    if plan.empty:
        figures = laying.unmoved(now)
    else:
        figures, page = change.written(daemon, space_id, plan, now, shown["words"] or shown["say"], of)
    what = "wished" if page or plan.stand else "told" if figures.line else "asked"
    out = answer(daemon, space_id, figures, what, "", now)
    if page:
        out["page"] = page
    return out


def answer(daemon: Daemon, space_id: str, now: Laid, what: str, sentence: str, base: Base) -> PageSaid:
    """What stands after her answer, for the window: the rows hold what the page promised to read, no more."""
    used = versions.used(daemon, space_id)
    rows: list[PageRecord] = [r for r in now.records if ref_of(r) in now.refs]
    out: PageSaid = {
        "what": cast(Any, what),
        "say": sentence,
        "rows": compose.given(now.own, used["promise"] if used else base.promise, rows),
        "figures": now.figures,
        "lists": now.lists,
        "touched": now.refs,
        "removed": now.removed,
        "stands": now.stands,
        "offers": [],
    }
    named = {
        r["key"]: r["fields"].get("value")
        for r in now.records
        if r["kind"] == "value" and f"{{value:{r['key']}}}" in sentence
    }
    if named:
        out["values"] = named
    if now.line:
        out["change"] = now.line
    return out

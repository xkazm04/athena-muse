"""What she would change, in parts the person says yes or no to one by one (ADR 0186). Pure.

A part is the smallest thing one can say yes or no to on its own: a new point with its own ties, or one point
or area that changes, moves or goes, or one tie, one clash. What needs something another part brings says so
(`needs`), and is taken with it. Each part says what it would do (`changed`), worked out by the same door that
does it (`lab/changes.py`) on a copy, so what is promised is what happens; it is worked out again whenever the
design moves, and a part that no longer fits, or would change what is newer than itself, leaves.

An offer as it is kept is `contracts.LabOffer` and, for the daemon alone, `asked` (the question it answers,
which comes back when nothing of it is taken), `over` and `settled` (the waiting questions and wishes that end
once something of it is), and `took` (something was). A part also has `by` (what it comes from) and `rev` (the
design it was written for)."""

from __future__ import annotations

from collections.abc import Collection, Iterable
from typing import Any, Literal

from athena.clock import mint
from athena.contracts import LabOrigin, LabSourceOf
from athena.lab import changes as lab
from athena.lab import sums
from athena.lab.changes import Applied, Design
from athena.lab.lists import in_numbers

Offer = dict[str, Any]
Part = dict[str, Any]
#: What a part comes from: the person's words, an idea they took in words, her draft, or a page she read.
By = Literal["words", "idea", "draft", "page"]

OFFER_PREFIX = "f_"
PART_PREFIX = "t_"
_ORIGIN: dict[By, LabOrigin] = {"words": "person", "idea": "athena", "draft": "athena", "page": "page"}
#: The door each is read at: what she brings by herself may do less than what the person said.
_DOOR: dict[By, LabSourceOf] = {"words": "words", "idea": "idea", "draft": "draft", "page": "page"}
_OURS = ("by", "rev")
NEW_MAX = 12  # points something new still needs, which nobody named
WOULD_MAX = 200  # characters of what a part would have done, as it is remembered


# --- made ------------------------------------------------------------------------------------------------


def made(
    design: Design,
    written: Iterable[Any],
    by: By,
    basis_rev: int,
    rev: int,
    *,
    ideas: Iterable[dict[str, Any]] = (),
    waiting: Iterable[Part] = (),
) -> tuple[list[Part], list[dict[str, str]]]:
    """The parts of what was written for the design at `basis_rev`, each of `ideas` as one part of its own
    before them, and what fitted nowhere. `waiting`: the parts that wait already; these stand beside them."""
    had = list(waiting)
    base = _with(design, had, rev)
    listed: list[tuple[Any, int]] = []
    of_idea: list[dict[str, Any] | None] = []
    for idea in ideas:
        listed += [(c, idea["basis_rev"]) for c in idea["changes"]]
        of_idea += [idea] * len(idea["changes"])
    theirs = [(c, basis_rev) for c in written]
    fits, done = lab.exact(base, [*listed, *theirs], _DOOR[by], rev)
    of_idea += [None] * len(theirs)
    parts = _grouped(fits, of_idea, by, basis_rev)
    _need(base, had, parts)
    whole = _ordered(parts)
    stands, _ = weighed(design, [*had, *_tried(design, had, whole, rev)], rev)
    old = {p["id"] for p in had}
    return [p for p in stands if p["id"] not in old], done.dropped


def reached(design: Design, offer: Offer, found: dict[str, Any], basis_rev: int, rev: int) -> Offer:
    """The offer with what it touches (`reading.reach`): a clash, or a tie from the point touched to the new
    one, as a part of its own, so that it is taken or left like any other; and the points it still needs. What
    is tied already is told by the part that ties it."""
    had: list[Part] = [dict(p) for p in offer["parts"]]
    base = _with(design, had, rev)
    names: dict[str, str] = {}
    parts: list[Part] = []

    def bring(change: dict[str, Any], by: By, **more: Any) -> bool:
        nonlocal base
        fits, done = lab.exact(base, [(change, basis_rev)], _DOOR[by], rev)
        if not fits:
            return False
        names.update(done.ids)
        base = done.design
        changes = [c for _, c in fits]
        parts.append({"id": mint(PART_PREFIX), "changes": changes, "by": by, "rev": basis_rev, **more})
        return True

    for one in found["new"][:NEW_MAX]:
        up = names.get(one["under"], one["under"])
        home = base["points"].get(up)
        where = {"area": home["area"], "under": up} if home else {"area": up}
        more = {"open": True} if one.get("open") else {}
        bring(
            {"do": "point_add", "id": one["id"], **where, "name": one["name"], "text": one["text"], **more},
            "draft",
        )
    first = next(c["id"] for p in had for c in p["changes"] if c["do"] == "point_add")
    for hit in found["hits"]:
        by = names.get(hit["by"], hit["by"])
        by = by if by in base["points"] and by not in design["points"] else first
        told = [{k: hit[k] for k in ("id", "how", "why")}]
        change = (
            {"do": "clash", "a": by, "b": hit["id"], "why": hit["why"]}
            if hit["how"] == "clash"
            else {"do": "link", "point": hit["id"], "on": by, "why": hit["why"]}
        )
        if not bring(change, "words", hits=told):
            part = next((p for p in (*had, *parts) if any(c.get("id") == by for c in p["changes"])), had[0])
            part["hits"] = [*part.get("hits", []), *told]
    _need(design, had, parts)
    rest = {k: v for k, v in offer.items() if k not in ("reach_due", "says", "ask")}
    more_ = {k: found[k] for k in ("says", "ask") if found.get(k)}
    return {**rest, **more_, "parts": [*had, *_ordered(parts)]}


def _grouped(
    fits: list[tuple[int, Any]], of_idea: list[dict[str, Any] | None], by: By, basis_rev: int
) -> list[Part]:
    """The changes by what each is about, in the order they came."""
    parts: dict[str, Part] = {}
    home: dict[str, str] = {}  # a point or an area -> the part it is in
    born: list[str] = []
    for n, c in fits:
        do, idea = c["do"], of_idea[n]
        key = f"{do}{n}"
        if do in ("order", "look"):
            key = do
        elif do == "link":  # it belongs to the new point it ties, the later one of two
            new = [k for k in born if k in (c["point"], c["on"])]
            key = home[new[-1]] if new else key
        elif do not in ("unlink", "clash"):
            key = home.get(c["id"], c["id"])
            if do in ("point_add", "area_add"):
                born.append(c["id"])
        if idea is not None:
            key = idea["id"]
        if "id" in c:
            home.setdefault(c["id"], key)
        if key not in parts:
            of = {"by": "idea", "rev": idea["basis_rev"], "idea": idea["id"]} if idea else {}
            parts[key] = {"id": mint(PART_PREFIX), "changes": [], "by": by, "rev": basis_rev, **of}
        parts[key]["changes"].append(c)
    return list(parts.values())


def _refs(change: Any) -> set[str]:
    """What a change names that has to be there before it."""
    own = () if change["do"] in ("point_add", "area_add") else ("id",)
    out = {change[k] for k in (*own, "area", "beside", "under", "point", "on", "a", "b") if change.get(k)}
    named = f"{change.get('text', '')} {change['sum']}" if "sum" in change else str(change.get("text", ""))
    out |= {p for p, _ in (sums.refs(named) if "sum" in change else sums.braced(named))} - {change.get("id")}
    if change["do"] == "order":
        out |= {k for part in change["sentence"] for k in part["areas"]} | set(change["under"])
    return out


def _need(design: Design, had: list[Part], parts: list[Part]) -> None:
    """What each part needs of the others: what it names and they bring; the words that make a clash; and,
    before an area goes, the points moved out of it, which would go with it."""
    brings: dict[str, str] = {}
    rewords: dict[str, str] = {}
    leaves: dict[str, list[str]] = {}
    for part in [*had, *parts]:
        for c in part["changes"]:
            if c["do"] in ("point_add", "area_add"):
                brings[c["id"]] = part["id"]
            elif c["do"] == "point_change":
                rewords[c["id"]] = part["id"]
            elif c["do"] == "point_move" and c["id"] in design["points"]:
                leaves.setdefault(design["points"][c["id"]]["area"], []).append(part["id"])
    for part in parts:
        needs: list[str] = []
        for c in part["changes"]:
            needs += [brings[k] for k in sorted(_refs(c)) if k in brings]
            if c["do"] == "clash":
                needs += [rewords[k] for k in (c["a"], c["b"]) if k in rewords]
            if c["do"] == "clash_over":  # what settled it, when that is offered too
                ends = design["clashes"].get(c["id"], {})
                needs += [rewords[k] for k in (ends.get("a"), ends.get("b")) if k in rewords]
            if c["do"] == "area_out":
                needs += leaves.get(c["id"], [])
        _set_needs(part, needs)


def _set_needs(part: Part, needs: Iterable[str]) -> None:
    listed = [k for k in dict.fromkeys(needs) if k != part["id"]]
    part.pop("needs", None)
    if listed:
        part["needs"] = listed


def _ordered(parts: list[Part]) -> list[Part]:
    """Each after what it needs."""
    left, out = list(parts), list[Part]()
    while left:
        open_ = {p["id"] for p in left}
        ready = next((p for p in left if not open_ & set(p.get("needs", []))), left[0])
        left.remove(ready)
        out.append(ready)
    return out


def _tried(design: Design, had: list[Part], parts: list[Part], rev: int) -> list[Part]:
    """What naming does not show: a part that fits only after another one, as where that one gives a name
    free, needs it too."""
    every = [*had, *parts]
    by_id = {p["id"]: p for p in every}

    def whole(part: Part, needs: Collection[str]) -> bool:
        first = _all_needs(needs, by_id)
        base = _with(design, [p for p in every if p["id"] in first], rev)
        return len(_try(base, part, rev)[0]) == len(part["changes"])

    for part in parts:
        needs: list[str] = part.get("needs", [])
        if whole(part, needs):
            continue
        more = [p["id"] for p in every[: every.index(part)] if p["id"] not in needs]
        if not whole(part, [*needs, *more]):
            continue
        for one in list(more):
            fewer = [k for k in more if k != one]
            if whole(part, [*needs, *fewer]):
                more = fewer
        _set_needs(part, [*needs, *more])
    return parts


def _all_needs(ids: Iterable[str], by_id: dict[str, Part]) -> set[str]:
    """These parts and everything they need, one through another. What was taken is no part any more."""
    out: set[str] = set()
    todo = [k for k in ids if k in by_id]
    while todo:
        key = todo.pop()
        if key not in out:
            out.add(key)
            todo += [k for k in by_id[key].get("needs", []) if k in by_id]
    return out


# --- done, or tried --------------------------------------------------------------------------------------


def do(design: Design, part: Part, rev: int, *, settles: str | None = None) -> Applied:
    """What a yes to this part does."""
    origin = _ORIGIN[part["by"]]
    return lab.apply(design, part["changes"], "offer", rev, settles=settles, origin=origin)


def _try(design: Design, part: Part, rev: int) -> tuple[list[tuple[int, Any]], Applied]:
    origin = _ORIGIN[part["by"]]
    return lab.exact(design, [(c, None) for c in part["changes"]], "offer", rev, origin=origin)


def _with(design: Design, parts: Iterable[Part], rev: int) -> Design:
    for part in parts:
        design = do(design, part, rev).design
    return design


def _newer(design: Design, part: Part) -> bool:
    """Whether something the part would change has changed since it was written."""
    named = lab.touches(design, part["changes"])
    rows = [design["points"][k] for k in named]
    rows += [
        design["areas"][c["id"]]
        for c in part["changes"]
        if c["do"] in ("area_change", "area_out") and c["id"] in design["areas"]
    ]
    return any(row["at_rev"] > part["rev"] for row in rows)


def weighed(design: Design, parts: Iterable[Part], rev: int) -> tuple[list[Part], list[Part]]:
    """The parts that stand on the design as it is now, each with what it would do, and those that left. A
    part is weighed after what it needs, and leaves with it."""
    listed = list(parts)
    given: dict[str, str] = {}
    stands: list[Part] = []
    gone: list[Part] = []
    base: dict[tuple[str, ...], Design] = {(): design}

    def on(ids: tuple[str, ...]) -> Design:
        if ids not in base:
            last = next(p for p in stands if p["id"] == ids[-1])
            base[ids] = do(on(ids[:-1]), last, rev).design
        return base[ids]

    here = {p["id"] for p in listed}
    for raw in listed:
        part = {**raw, "changes": [lab.given(c, given) for c in raw["changes"]]}
        _set_needs(part, [k for k in raw.get("needs", []) if k in here])  # what was taken is needed no more
        by_id = {p["id"]: p for p in stands}
        idea = design["ideas"].get(part["idea"]) if "idea" in part else None
        over = "idea" in part and (idea is None or idea["state"] != "open")
        if over or any(k not in by_id for k in part.get("needs", [])) or _newer(design, part):
            gone.append(part)
            continue
        first = _all_needs(part.get("needs", []), by_id)
        fits, done = _try(on(tuple(p["id"] for p in stands if p["id"] in first)), part, rev)
        if (
            not fits and done.ids and not done.dropped
        ):  # its area is there by now: what needs it means that one
            given |= done.ids
            here.discard(part["id"])
            continue
        if not fits:
            gone.append(part)
            continue
        # an id that somebody else took meanwhile: the parts behind it mean this one
        given |= {k: v for k, v in done.ids.items() if k != v and any(c.get("id") == v for _, c in fits)}
        taken = [{"id": part["idea"], "what": "kept"}] if "idea" in part else []
        stands.append({**part, "changes": [c for _, c in fits], "changed": [*done.changed, *taken]})
    return stands, gone


def fitted(design: Design, offer: Offer | None, rev: int) -> tuple[Offer | None, list[Part]]:
    """The offer as it fits this design, None when nothing of it does, and the parts that left."""
    if offer is None:
        return None, []
    stands, gone = weighed(design, offer["parts"], rev)
    return ({**offer, "parts": stands} if stands else None), gone


def chosen(offer: Offer, take: Collection[str], leave: Collection[str]) -> tuple[list[Part], list[Part]]:
    """The parts taken, with all they need, and those left, with all that need them."""
    by_id = {p["id"]: p for p in offer["parts"]}
    yes = _all_needs(take, by_id)
    no = {p["id"] for p in offer["parts"] if _all_needs([p["id"]], by_id) & set(leave)}
    return [p for p in offer["parts"] if p["id"] in yes], [p for p in offer["parts"] if p["id"] in no]


def without(parts: list[Part], ids: Collection[str]) -> list[Part]:
    """The parts but these and what needs them."""
    by_id = {p["id"]: p for p in parts}
    return [p for p in parts if not _all_needs([p["id"]], by_id) & set(ids)]


def shown(design: Design, offer: Offer) -> dict[str, Any]:
    """As the wire carries it."""
    out = {
        k: offer[k] for k in ("id", "at", "why", "said", "reply", "says", "ask", "basis_rev") if offer.get(k)
    }
    # read together, since a sum in one part may add up what another brings
    listed = iter(in_numbers(design, [c for p in offer["parts"] for c in p["changes"]]))
    parts = [{**p, "changes": [next(listed) for _ in p["changes"]]} for p in offer["parts"]]
    return {**out, "parts": [{k: v for k, v in p.items() if k not in _OURS} for p in parts]}


# --- in words, for her calls and for what is remembered --------------------------------------------------


def would(design: Design, part: Part) -> str:
    """What the part would do, for a model and for what is remembered of it."""
    names: dict[str, str] = {
        k: r["name"] for name in ("areas", "points", "ideas") for k, r in design[name].items()
    }
    for c in part["changes"]:
        if c["do"] in ("point_add", "area_add"):
            names[c["id"]] = c["name"]

    def name(key: str) -> str:
        return names.get(key, key)

    said: list[str] = []
    for c in in_numbers(design, part["changes"]):
        match c["do"]:
            case "point_add":
                said.append(f"new in {name(c.get('under') or c['area'])}: {c['name']}: {c['text']}")
            case "area_add":
                said.append(f"a new area: {c['name']}: {c['about']}")
            case "point_change" | "area_change":
                new = [c[k] for k in ("name", "text", "about") if c.get(k)]
                said.append(f"{name(c['id'])} would say: {': '.join(new)}")
            case "point_move":
                said.append(f"{name(c['id'])} would move to {name(c.get('under') or c['area'])}")
            case "point_out" | "area_out":
                said.append(f"{name(c['id'])} would go")
            case "link":
                said.append(f"{name(c['point'])} would rest on {name(c['on'])}")
            case "unlink":
                said.append(f"{name(c['point'])} would no longer rest on {name(c['on'])}")
            case "clash":
                said.append(f"{name(c['a'])} and {name(c['b'])} would clash: {c['why']}")
            case "clash_over":
                said.append(f"a clash would be over: {c['why']}")
            case "order":
                said.append(f"the cards would stand under: {' '.join(p['words'] for p in c['sentence'])}")
            case "look":
                said.append(f"it would look like this: {c['words']}")
    text: str = "; ".join(said)
    if "idea" in part:
        text = f"your idea {name(part['idea'])}: {text}"
    return str(text) if len(text) <= WOULD_MAX else f"{text[:WOULD_MAX].rstrip()} ..."


def named(design: Design, part: Part) -> str:
    """What a part is about, by its name; empty for the order and the look, which have none."""
    if "idea" in part:
        return str(design["ideas"][part["idea"]]["name"])
    first = part["changes"][0]
    if first["do"] in ("point_add", "area_add"):
        return str(first["name"])
    key = first.get("id") or first.get("point") or first.get("a")
    row = design["points"].get(key) or design["areas"].get(key)
    return str(row["name"]) if row else ""

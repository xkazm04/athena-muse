"""The one door a design changes through (ADR 0101, docs/features/think-lab.md).

A design is what a lab has drawn: maps of areas, points, links, clashes and ideas by id, in the order they
came, with how the cards are ordered and how it looks. Nothing in it is ever removed: what is taken out, a
link that ended and a clash that was settled keep their row and say so.

`apply` takes a list of changes, from whatever wrote it, and checks each one on its own against the design as
it stands after the ones before it. One that does not fit is left out with its reason and the others stand. It
answers a new design and leaves the one it was given alone, with `before`: what each row it touched held, so
`take_back` gives back exactly the design there was. Nothing here calls a model, reads a store or knows the
time.
"""

from __future__ import annotations

import copy
import hashlib
import json
import re
from collections.abc import Callable, Collection, Iterable
from dataclasses import dataclass, field
from datetime import date
from typing import Any, NotRequired, get_args, get_origin, get_type_hints

from athena.contracts import (
    LAB_AREA_NAME_MAX,
    LAB_AREAS_MAX,
    LAB_CHANGES_MAX,
    LAB_EACH_MAX,
    LAB_EACH_NAME_MAX,
    LAB_LOOSE,
    LAB_OWN_TEXT_MAX,
    LAB_PARTS_MAX,
    LAB_PARTS_MIN,
    LAB_POINT_NAME_MAX,
    LAB_POINTS_MAX,
    LAB_TEXT_MAX,
    LabChange,
    LabChanged,
    LabOrigin,
    LabSourceOf,
    LabState,
    LabWhat,
)
from athena.lab import sums

#: `{"areas": {id: …}, "points": …, "links": …, "clashes": …, "ideas": …, "order": …, "look": …}`
Design = dict[str, Any]
MAPS = ("areas", "points", "links", "clashes", "ideas")
SINGLES = ("order", "look")
#: What each row it touched held before, by map and id (None: it was not there), and each single.
Before = dict[str, Any]

#: Ten hues far apart, handed to areas in turn; the window draws them from its own palettes. None lies between
#: 45 and 105: amber says that something waits for the person, and nothing else may look like it.
HUES = (205, 262, 150, 330, 28, 290, 235, 120, 8, 178)
#: What areas were given before that, and what they wear now.
_ONCE = {52: 235, 95: 120}
ABOUT_MAX = 90
GROUP_MAX = 32
LOOK_MAX = 400
PART_WORDS_MAX = 60
WAYS_MAX = 4
FIGURES_MAX = 12  # of one point
UNIT_MAX = 40

_KINDS: dict[str, type] = {
    get_args(get_type_hints(kind)["do"])[0]: kind  # {"area_add": LabAreaAdd, …}
    for kind in get_args(LabChange)
}
#: The fields each kind has, and whether it needs them. Read from the annotations: with these kept as text,
#: `__required_keys__` calls every field required.
_FIELDS: dict[str, dict[str, bool]] = {
    do: {k: get_origin(t) is not NotRequired for k, t in get_type_hints(kind, include_extras=True).items()}
    for do, kind in _KINDS.items()
}
#: What each source of a round may do. A page only adds, and a draft may also change or take out drafts;
#: nothing they bring is kept yet, and neither touches what is. Only the person says that something still
#: holds.
_ALL = frozenset(_KINDS) - {"hold"}
_ADDS = frozenset({"area_add", "point_add", "link", "clash"})
MAY: dict[LabSourceOf, frozenset[str]] = {
    "answer": _ALL,
    "words": _ALL,
    "put": _ALL,
    "hand": frozenset(_KINDS),
    "offer": _ALL,
    "idea": _ALL,
    "draft": _ADDS | {"point_change", "point_out", "clash_over"},
    "page": _ADDS,
    "keep": frozenset(),
    "undo": frozenset(),
    "again": frozenset(),
}
_ORIGIN: dict[LabSourceOf, LabOrigin] = {
    "answer": "person",
    "words": "person",
    "put": "person",
    "hand": "person",
    "offer": "person",  # else `apply` is told
    "idea": "athena",
    "draft": "athena",
    "page": "page",
}
_NAMED = re.compile(r"\bp_[a-z0-9_]+")
_ID = re.compile(r"[^a-z0-9]+")


class Unfit(Exception):
    """Why one change was left out, for the round's row and for the model's next call."""


@dataclass
class Applied:
    design: Design
    changed: list[LabChanged]
    before: Before
    dropped: list[dict[str, str]] = field(default_factory=list)  # {"do", "why"}
    ids: dict[str, str] = field(default_factory=dict)  # an id as written -> the id it was given


def empty() -> Design:
    return {**{name: {} for name in MAPS}, "order": None, "look": None}


def alive(row: dict[str, Any] | None) -> bool:
    return row is not None and row.get("state") != "out"


def hue_worn(row: dict[str, Any]) -> int:
    """The colour an area has for good."""
    hue: int = row["hue"]
    return _ONCE.get(hue, hue)


def under(points: dict[str, Any]) -> dict[str, list[str]]:
    """What stands right under each point, of what is alive, in the order it came."""
    out: dict[str, list[str]] = {}
    for key, row in points.items():
        if alive(row) and row.get("under"):
            out.setdefault(row["under"], []).append(key)
    return out


def beneath(points: dict[str, Any], key: str) -> list[str]:
    """All that is a part of it, near and far."""
    kids, out = under(points), [key]
    for at in out:  # grows while it is read
        out += kids.get(at, [])
    return out[1:]


def way_up(points: dict[str, Any], key: str) -> list[str]:
    """The points it is a part of, the nearest first."""
    out: list[str] = []
    at = points[key].get("under")
    while at and at not in out:
        out.append(at)
        at = points[at].get("under")
    return out


def lacks(design: Design) -> dict[str, list[str]]:
    """What a point should have as the ones beside it, and nobody wrote: names, by the point."""
    points, kids = design["points"], under(design["points"])
    out: dict[str, list[str]] = {}
    for key, row in points.items():
        home = points[row["under"]] if row.get("under") else design["areas"].get(row["area"])
        if not alive(row) or not home or not home.get("each"):
            continue
        has = {points[k]["name"].casefold() for k in kids.get(key, [])}
        has |= {n.casefold() for n in row.get("without", ())}
        if missing := [n for n in home["each"] if n.casefold() not in has]:
            out[key] = missing
    return out


def _next_hue(areas: dict[str, Any]) -> int:
    """The first that no area has; where all are taken, the first of those the fewest have."""
    worn = [hue_worn(a) for a in areas.values() if alive(a)]
    return min(HUES, key=worn.count)


def link_id(point: str, on: str) -> str:
    return f"{point}>{on}"


# --- reading what a model wrote -------------------------------------------------------------------------


def _text(value: Any, most: int, what: str, *, least: int = 1) -> str:
    if not isinstance(value, str):
        raise Unfit(f"{what} is missing")
    text = " ".join(value.split())
    if len(text) < least:
        raise Unfit(f"{what} is empty")
    if len(text) > most:
        raise Unfit(f"{what} has {len(text)} characters, at most {most}")
    return text


def _maybe(change: dict[str, Any], key: str, most: int) -> str | None:
    """A field that may be left out; an empty one counts as left out."""
    value = change.get(key)
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    return _text(value, most, key)


def headline(text: str, most: int = LAB_POINT_NAME_MAX) -> str:
    """The name of a thought that is longer than a name may be: its first words, with a sign that it was
    cut. `said` in the window's `hand.ts` cuts the same way."""
    if len(text) <= most:
        return text
    at = text[:most].rfind(" ")
    cut = text[: at if at > most / 2 else most - 1]
    return cut.rstrip(" ,;:.\u2013-") + "…"


def clean(raw: Any) -> LabChange:
    """One change with only the fields its kind has, or Unfit. Ids are checked by `apply`, which knows the
    design."""
    if not isinstance(raw, dict):
        raise Unfit("it is not a change")
    fields = _FIELDS.get(str(raw.get("do")))
    if fields is None:
        raise Unfit(f"no change is called {str(raw.get('do'))[:30]}")
    out = {k: v for k, v in raw.items() if k in fields and v is not None}
    missing = [k for k, needed in fields.items() if needed and k not in out]
    if missing:
        raise Unfit(f"it has no {missing[0]}")
    return out  # type: ignore[return-value]


# --- one change ------------------------------------------------------------------------------------------


class _Work:
    """The design being changed, and everything one list has done to it so far."""

    def __init__(
        self,
        design: Design,
        source: LabSourceOf,
        rev: int,
        basis_rev: int | None,
        origin: LabOrigin | None = None,
        moved: Collection[str] = (),
    ) -> None:
        self.design = copy.deepcopy(design)
        self.source = source
        self.origin = origin or _ORIGIN.get(source, "athena")
        self.rev = rev
        self.basis_rev = basis_rev
        self.before: Before = {}
        self.what: dict[str, LabWhat] = {}
        self.ids: dict[str, str] = {}
        self.mine: set[str] = set()  # the ids this list added
        self.beside: dict[str, str] = {}  # a new area -> the one it said it stands with
        self.moved = moved  # what the person's last steps changed: her drafts may follow from it
        self.reasoned: set[str] = set()  # the ties whose reason this list wrote

    # rows

    def remember(self, name: str, key: str) -> None:
        was = self.before.setdefault(name, {})
        if key not in was:
            was[key] = copy.deepcopy(self.design[name].get(key))

    def put(self, name: str, key: str, row: dict[str, Any]) -> None:
        self.remember(name, key)
        self.design[name][key] = row

    def single(self, name: str, value: Any) -> None:
        self.before.setdefault(name, copy.deepcopy(self.design[name]))
        self.design[name] = value

    def mark(self, key: str, what: LabWhat) -> None:
        """The strongest thing that happened to it: what is new stays new."""
        if self.what.get(key) == "new" and what in ("changed", "kept"):
            return
        self.what[key] = what

    # ids

    def find(self, name: str, raw: Any, what: str) -> str:
        """The id meant, alive in the design."""
        key = str(raw)
        for candidate in (self.ids.get(key), key, self.ids.get(self.shaped(key, name))):
            if candidate is not None and alive(self.design[name].get(candidate)):
                return candidate
        shaped = self.shaped(key, name)
        if alive(self.design[name].get(shaped)):
            return shaped
        raise Unfit(f"there is no {what} {key[:40]}")

    @staticmethod
    def shaped(raw: str, name: str) -> str:
        prefix = "a_" if name == "areas" else "p_"
        bare = _ID.sub("_", raw.lower().removeprefix(prefix)).strip("_")[:36]
        return prefix + (bare or "x")

    def mint(self, name: str, raw: Any) -> str:
        """An id nothing in the design ever had."""
        base = shaped = self.shaped(str(raw), name)
        n = 2
        while shaped in self.design[name]:
            shaped = f"{base}_{n}"
            n += 1
        self.ids[str(raw)] = self.ids[base] = shaped
        self.mine.add(shaped)
        return shaped

    def mine_alone(self, area: str) -> str:
        """The thoughts that belong nowhere yet are the person's: she may take them out of there,
        and does nothing else with that place."""
        if area == LAB_LOOSE and self.source != "hand":
            raise Unfit("only the person puts what is not sorted yet there")
        return area

    @property
    def state(self) -> LabState:
        return "draft" if self.source in ("draft", "page") else "kept"

    def fresh_name(self, name: str, text: str, but: str | None = None, under: str | None = None) -> str:
        """Parts of one thing have names of their own; parts of two things may share one."""
        worn = {
            row["name"].casefold()
            for key, row in self.design[name].items()
            if key != but and alive(row) and row.get("under") == under
        }
        if text.casefold() not in worn:
            return text
        if self.source != "hand":
            raise Unfit(f"{text} is there already")
        # the person may write the same words twice: the second gets a number, and none is refused
        most = LAB_AREA_NAME_MAX if name == "areas" else LAB_POINT_NAME_MAX
        n = 2
        while (one := f"{text[: most - 1 - len(str(n))].rstrip()} {n}").casefold() in worn:
            n += 1
        return one

    def own_words(
        self, c: dict[str, Any], says: str, most: int, row: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        """What the person typed as a name that is too long for one: it stands whole in the text, and the
        name is its beginning. Nothing they wrote is refused for its length, and nothing of it is cut."""
        name = " ".join(c["name"].split()) if isinstance(c.get("name"), str) else ""
        if self.source != "hand" or len(name) <= most:
            return c
        old = str(row[says]) if row and headline(str(row[says]), most) != row["name"] else ""
        rest = " ".join(str(c.get(says) or old).split())
        whole = rest if rest.startswith(name) else f"{name} {rest}".strip()
        return {**c, "name": headline(name, most), says: whole}

    def text_max(self, most: int = LAB_TEXT_MAX) -> int:
        return LAB_OWN_TEXT_MAX if self.source == "hand" else most

    def not_stale(self, name: str, key: str) -> None:
        """Words written for an older design do not go over newer ones. What this list itself did to the row
        does not count: it may move a point and then reword it."""
        was = self.before.get(name, {}).get(key) or self.design[name][key]
        if self.basis_rev is not None and was["at_rev"] > self.basis_rev and key not in self.mine:
            raise Unfit(f"{was['name']} has changed since this was written")

    def not_kept(self, key: str) -> None:
        """Her drafts are hers to change; what the person kept is not."""
        if self.source == "draft" and self.design["points"][key]["state"] == "kept":
            raise Unfit("a draft never changes what is kept")

    # the changes

    def area_add(self, c: dict[str, Any]) -> None:
        if self.mine_alone(str(c["id"])) == LAB_LOOSE and (old := self.design["areas"].get(LAB_LOOSE)):
            # there is one such place, however often it is asked for
            self.ids[LAB_LOOSE] = LAB_LOOSE
            if not alive(old):
                self.put("areas", LAB_LOOSE, {k: v for k, v in old.items() if k != "why"} | {"state": "kept"})
                self.mark(LAB_LOOSE, "new")
            return
        if sum(alive(a) for a in self.design["areas"].values()) >= LAB_AREAS_MAX:
            raise Unfit(f"there are {LAB_AREAS_MAX} areas already")
        c = self.own_words(c, "about", LAB_AREA_NAME_MAX)
        name = self.fresh_name("areas", _text(c["name"], LAB_AREA_NAME_MAX, "the name"))
        about = _text(c["about"], self.text_max(ABOUT_MAX), "what it is about")
        beside = self.find("areas", c["beside"], "area") if c.get("beside") else None
        draw, each = _maybe(c, "draw", LOOK_MAX), _each(c.get("each"))
        key = self.mint("areas", c["id"])
        row = {
            "id": key,
            "name": name,
            "about": about,
            "state": self.state,
            "at_rev": self.rev,
            "hue": _next_hue(self.design["areas"]),
        }
        if draw:
            row["draw"] = draw
        if each:
            row["each"] = each
        self.put("areas", key, row)
        self.mark(key, "new")
        if beside:
            self.beside[key] = beside

    def area_change(self, c: dict[str, Any]) -> None:
        key = self.mine_alone(self.find("areas", c["id"], "area"))
        row = self.design["areas"][key]
        c = self.own_words(c, "about", LAB_AREA_NAME_MAX, row)
        about = _maybe(c, "about", self.text_max(ABOUT_MAX))
        new = {"name": _maybe(c, "name", LAB_AREA_NAME_MAX), "about": about}
        new["draw"] = _maybe(c, "draw", LOOK_MAX)
        said: dict[str, Any] = {k: v for k, v in new.items() if v is not None}
        if (each := _each(c.get("each"))) is not None:
            said["each"] = each
        if "name" in said:
            said["name"] = self.fresh_name("areas", str(said["name"]), but=key)
        self.not_stale("areas", key)
        if all(row.get(k) == v for k, v in said.items()):
            raise Unfit("it changes nothing")
        self.put("areas", key, {**row, **said, "at_rev": self.rev})
        self.mark(key, "changed")

    def area_out(self, c: dict[str, Any]) -> None:
        key = self.mine_alone(self.find("areas", c["id"], "area"))
        why = _text(c["why"], LAB_TEXT_MAX, "the why")
        for point, row in list(self.design["points"].items()):
            if row["area"] == key and alive(row):
                self.leave(point, why)
        self.put("areas", key, {**self.design["areas"][key], "state": "out", "why": why})
        self.mark(key, "out")

    def point_add(self, c: dict[str, Any]) -> None:
        if sum(alive(p) for p in self.design["points"].values()) >= LAB_POINTS_MAX:
            raise Unfit(f"there are {LAB_POINTS_MAX} points already")
        up = self.find("points", c["under"], "point") if c.get("under") else None
        home = self.design["points"][up]["area"] if up else self.find("areas", c["area"], "area")
        area = self.mine_alone(home)
        c = self.own_words(c, "text", LAB_POINT_NAME_MAX)
        name = self.fresh_name("points", _text(c["name"], LAB_POINT_NAME_MAX, "the name"), under=up)
        text = _text(c["text"], self.text_max(), "the text")
        more = {"group": _maybe(c, "group", GROUP_MAX), "like": _maybe(c, "like", LAB_TEXT_MAX)}
        figures = _figures(c.get("figures"))
        sources = _sources(c.get("sources"))
        if self.source == "page" and not sources:
            raise Unfit("it names no page it was read from")
        key = self.mint("points", c["id"])
        row = {
            "id": key,
            "area": area,
            "name": name,
            "text": text,
            "state": self.state,
            "origin": self.origin,
            "at_rev": self.rev,
            **{k: v for k, v in more.items() if v},
        }
        if sources:
            row["sources"] = sources
        if c.get("fact") is True:
            row["fact"] = True
        if up:
            row["under"] = up
        if c.get("open") is True:
            row["open"] = True
        for names in ("each", "without"):
            if listed := _each(c.get(names)):
                row[names] = listed
        if figures:
            row["figures"] = figures
        self.put("points", key, row)
        try:
            self.reckon(key, text, c.get("sum"))
        except Unfit:  # it never was: nothing of it is told, or taken back
            del self.design["points"][key]
            del self.before["points"][key]
            raise
        self.mark(key, "new")
        self.keep_home(key)

    def keep_home(self, key: str) -> None:
        """What holds something kept is kept: the points it is a part of, and its area."""
        points = self.design["points"]
        for up in way_up(points, key) if points[key]["state"] == "kept" else []:
            if points[up]["state"] == "draft":
                self.put("points", up, {**points[up], "state": "kept"})
                self.mark(up, "kept")
        self.keep_area(points[key]["area"])

    def keep_area(self, area: str) -> None:
        """An area that holds something kept is kept."""
        row = self.design["areas"][area]
        if self.state == "kept" and row["state"] == "draft":
            self.put("areas", area, {**row, "state": "kept"})
            self.mark(area, "kept")

    def point_change(self, c: dict[str, Any]) -> None:
        key = self.find("points", c["id"], "point")
        self.not_stale("points", key)
        row = self.design["points"][key]
        follows = row["state"] == "kept" and str(c.get("follows")) in self.moved
        if not follows:
            self.not_kept(key)
        c = self.own_words(c, "text", LAB_POINT_NAME_MAX, row)
        new = {
            "name": _maybe(c, "name", LAB_POINT_NAME_MAX),
            "text": _maybe(c, "text", self.text_max()),
            "group": _maybe(c, "group", GROUP_MAX),
            "like": _maybe(c, "like", LAB_TEXT_MAX),
        }
        said: dict[str, Any] = {k: v for k, v in new.items() if v is not None}
        if isinstance(c.get("fact"), bool) and c["fact"] != row.get("fact", False):
            said["fact"] = c["fact"]
        if isinstance(c.get("open"), bool) and c["open"] != row.get("open", False):
            said["open"] = c["open"]
        for names in ("each", "without"):
            if (listed := _each(c.get(names))) is not None and listed != row.get(names, []):
                said[names] = listed
        if given_ := _figures(c.get("figures")):
            had = {f["key"]: f for f in row.get("figures", [])}
            said["figures"] = list({**had, **{f["key"]: f for f in given_}}.values())[:FIGURES_MAX]
        # name and text are one thought: a text that only repeated the old name goes with it, and a name
        # that was the cut form of the old text follows the new one
        cut = row["name"].endswith("…") and headline(row["text"]) == row["name"]
        if "name" in said and "text" not in said and (cut or row["text"] == row["name"]):
            said["text"] = said["name"]
        elif "text" in said and "name" not in said and cut:
            said["name"] = headline(str(said["text"]))
        if all(row.get(k) == v for k, v in said.items()) and not c.get("sum"):
            raise Unfit("it changes nothing")
        if "name" in said:
            said["name"] = self.fresh_name("points", str(said["name"]), but=key, under=row.get("under"))
        state = row["state"] if follows else self.state
        new_row = {**row, **said, "state": state, "at_rev": self.rev}
        for bare in ("open", "each", "without"):  # settled, or expected no more: it says nothing of either
            if not new_row.get(bare, True):
                del new_row[bare]
        self.put("points", key, new_row)
        try:
            self.reckon(key, said.get("text"), c.get("sum"))
        except Unfit:
            self.design["points"][key] = row
            raise
        self.mark(key, "changed")
        self.keep_home(key)

    def reckon(self, key: str, text: str | None, sum_: Any) -> None:
        """The point's sum, and the braces of its text, with every point they name as the design has it."""

        def there(raw: str) -> str:
            return key if self.shaped(raw, "points") == key else self.find("points", raw, "point")

        row = self.design["points"][key]
        if sum_ is not None:
            row["sum"] = self.sum_of(sum_, there)
        if text is not None and sums.ruled(text):
            raise Unfit('a sum stands in a point\'s own "sum", and its text names it as {p_x}')
        if text is not None and sums.braced(text):
            row["text"] = sums.renamed(text, there)
            if sums.speaks_of_limit(row["text"], self.design):
                raise Unfit("how far a sum is from its limit is shown beside it, and never stands in a text")
            if why := sums.untrue(row["text"], self.design, sums.worked(self.design)):
                raise Unfit(why[0])

    def sum_of(self, raw: Any, there: Callable[[str], str]) -> dict[str, str]:
        if not isinstance(raw, dict):
            raise Unfit("its sum has no rule")
        out: dict[str, str] = {}
        for part in ("rule", "most", "least"):
            if part != "rule" and raw.get(part) in (None, ""):
                continue
            rule = sums.renamed_rule(str(raw.get(part) or ""), there)
            try:
                sums.check(rule)
            except sums.Unread as e:
                raise Unfit(str(e)) from None
            for point, figure in sums.refs(rule):
                row = self.design["points"][point]
                if figure and all(f["key"] != figure for f in row.get("figures", [])):
                    raise Unfit(f"{point} has no figure {figure}")
                if not figure and "sum" not in row:
                    raise Unfit(f"{point} has no sum: name one of its figures")
            out[part] = rule
        if unit := _maybe(raw, "unit", UNIT_MAX):
            out["unit"] = unit
        return out

    def point_move(self, c: dict[str, Any]) -> None:
        key = self.find("points", c["id"], "point")
        points, row = self.design["points"], self.design["points"][key]
        up = self.find("points", c["under"], "point") if c.get("under") else None
        area = self.mine_alone(points[up]["area"] if up else self.find("areas", c["area"], "area"))
        if row["area"] == area and row.get("under") == up:
            raise Unfit("it is there already")
        parts = beneath(points, key)
        if up == key or up in parts:
            raise Unfit("a point cannot be a part of itself")
        # a group belongs to the area it left
        moved = {k: v for k, v in row.items() if k not in ("group", "under")}
        name = self.fresh_name("points", row["name"], but=key, under=up)
        # what it says is the same: only in another area is it looked at anew
        put = {**moved, "name": name, "area": area}
        if area != row["area"]:
            put["at_rev"] = self.rev
        self.put("points", key, {**put, "under": up} if up else put)
        for part in parts:
            if points[part]["area"] != area:
                self.put("points", part, {**points[part], "area": area})
        self.mark(key, "changed")
        if row["state"] == "kept":
            self.keep_home(key)

    def leave(self, key: str, why: str) -> None:
        """What is a part of it goes with it."""
        points = self.design["points"]
        for k in [key, *beneath(points, key)]:
            self.put("points", k, {**points[k], "state": "out", "why": why, "at_rev": self.rev})
            self.mark(k, "out")

    def point_out(self, c: dict[str, Any]) -> None:
        key, served = self.find("points", c["id"], "point"), str(c.get("follows"))
        if served not in self.moved or alive(self.design["points"].get(served)):
            self.not_kept(key)
        self.leave(key, _text(c["why"], LAB_TEXT_MAX, "the why"))

    def hold(self, c: dict[str, Any]) -> None:
        """It keeps its words and its revision: nothing written for it is older now. The round says it."""
        key = self.find("points", c["id"], "point")
        self.remember("points", key)
        self.mark(key, "kept")

    def link(self, c: dict[str, Any]) -> None:
        point, on = self.find("points", c["point"], "point"), self.find("points", c["on"], "point")
        if point == on:
            raise Unfit("a point cannot rest on itself")
        key, there = link_id(point, on), self.design["links"].get(link_id(point, on))
        hers = self.source in ("draft", "page") and not alive(there)
        if hers and self.design["points"][on]["state"] != "kept":
            raise Unfit("a draft rests on what is kept, never on another draft")
        why = _text(c["why"], LAB_TEXT_MAX, "the why")
        if alive(self.design["links"].get(link_id(on, point))):
            raise Unfit("they are linked already, the other way round")
        if alive(there) and there["why"] == why and not there.get("stale"):
            raise Unfit("they are linked already")
        self.put("links", key, {"point": point, "on": on, "why": why})
        self.reasoned.add(key)

    def unlink(self, c: dict[str, Any]) -> None:
        point, on = self.find("points", c["point"], "point"), self.find("points", c["on"], "point")
        row = self.design["links"].get(link_id(point, on))
        if not alive(row):
            raise Unfit("they are not linked")
        self.put("links", link_id(point, on), {**row, "state": "out"})

    def clash(self, c: dict[str, Any]) -> None:
        a, b = self.find("points", c["a"], "point"), self.find("points", c["b"], "point")
        if a == b:
            raise Unfit("a point cannot clash with itself")
        why = _text(c["why"], LAB_TEXT_MAX, "the why")
        if any(x["state"] == "open" and {x["a"], x["b"]} == {a, b} for x in self.design["clashes"].values()):
            raise Unfit("that clash is open already")
        key = f"c_{len(self.design['clashes']) + 1}"
        ask = _maybe(c, "ask", LAB_TEXT_MAX)
        row = {"id": key, "a": a, "b": b, "why": why, "state": "open"}
        self.put("clashes", key, {**row, "ask": ask} if ask else row)
        if isinstance(c.get("ways"), list):  # the question the daemon asks next; its ids are this list's
            self.design["clashes"][key]["ways"] = given(c["ways"][:WAYS_MAX], self.ids)
        self.mark(a, "clash")
        self.mark(b, "clash")

    def clash_over(self, c: dict[str, Any]) -> None:
        """Settled by what was said or changed since, and not by an answer to its question."""
        row = self.design["clashes"].get(str(c["id"]))
        if row is None or row["state"] != "open":
            raise Unfit(f"no clash {str(c['id'])[:20]} is open")
        why = _text(c["why"], LAB_TEXT_MAX, "the why")
        self.put("clashes", row["id"], {**row, "state": "settled", "over": why})

    def order(self, c: dict[str, Any]) -> None:
        placed: set[str] = set()

        def known(ids: Any) -> list[str]:
            out: list[str] = []
            for raw in ids if isinstance(ids, list) else []:
                key = self.mine_alone(self.find("areas", raw, "area"))
                if key in placed:
                    raise Unfit(f"{key} stands in two places")
                placed.add(key)
                out.append(key)
            return out

        if not isinstance(c["sentence"], list) or not LAB_PARTS_MIN <= len(c["sentence"]) <= LAB_PARTS_MAX:
            raise Unfit(f"the sentence needs {LAB_PARTS_MIN} to {LAB_PARTS_MAX} parts")
        sentence: list[dict[str, Any]] = []
        for part in c["sentence"]:
            if not isinstance(part, dict):
                raise Unfit("a part of the sentence is not one")
            words = _text(part.get("words"), PART_WORDS_MAX, "a part's words")
            areas = known(part.get("areas"))
            if not areas:
                raise Unfit(f"no area stands under {words}")
            sentence.append({"words": words, "areas": areas})
        under = known(c["under"])
        self.single("order", {"sentence": sentence, "under": under})

    def look(self, c: dict[str, Any]) -> None:
        self.single("look", _text(c["words"], LOOK_MAX, "the look"))

    def do(self, raw: Any) -> None:
        change: dict[str, Any] = dict(clean(self.homed(raw)))
        if change["do"] not in MAY[self.source]:
            raise Unfit(f"{self.source} may not do {change['do']}")
        getattr(self, change["do"])(change)

    def homed(self, raw: Any) -> Any:
        """A point that is a part of another needs no area said: it is that one's."""
        if isinstance(raw, dict) and raw.get("under") and raw.get("do") in ("point_add", "point_move"):
            up = self.design["points"][self.find("points", raw["under"], "point")]
            return {**raw, "area": up["area"]}
        return raw

    def exactly(self, raw: Any) -> dict[str, Any] | None:
        """The change with every id it names as the design has it; None for an area that is there already,
        which is then the one meant."""
        c: dict[str, Any] = dict(clean(self.homed(raw)))
        do = c["do"]
        if do == "area_add":
            name = _text(c["name"], LAB_AREA_NAME_MAX, "the name").casefold()
            areas = self.design["areas"].items()
            there = next((k for k, a in areas if alive(a) and a["name"].casefold() == name), None)
            if there is not None:
                self.ids[str(c["id"])] = self.ids[self.shaped(str(c["id"]), "areas")] = there
                return None
        kinds = {"area": "areas", "beside": "areas"}
        kinds |= dict.fromkeys(("point", "on", "a", "b", "under"), "points")
        if not do.endswith("_add"):
            kinds["id"] = "areas" if do.startswith("area") else "points"
        if do in ("point_add", "point_change"):
            self.exact_sums(c)
        for key, name in kinds.items():
            if c.get(key):
                c[key] = self.find(name, c[key], "area" if name == "areas" else "point")
        if do == "order":
            c = given(c, {k: v for k, v in self.ids.items() if v in self.design["areas"]})
        return c

    def exact_sums(self, c: dict[str, Any]) -> None:
        """The points that a sum and the braces of a text name, as the design has them; its own stays."""
        own = str(c["id"])

        def there(raw: str) -> str:
            return (
                raw
                if self.shaped(raw, "points") == self.shaped(own, "points")
                else self.find("points", raw, "point")
            )

        if isinstance(c.get("sum"), dict):
            rules = {k: v for k, v in c["sum"].items() if k in ("rule", "most", "least") and v}
            c["sum"] = {**c["sum"], **{k: sums.renamed_rule(str(v), there) for k, v in rules.items()}}
        if isinstance(c.get("text"), str):
            c["text"] = sums.renamed(c["text"], there)

    def place(self) -> None:
        """Every area has a place once the cards are ordered. One that nobody placed stands after its
        `beside`, else with the areas its points are tied to most, and one tied to nothing goes under the
        whole."""
        order = copy.deepcopy(self.design["order"])
        if order is None:
            return
        rows: list[list[str]] = [*(p["areas"] for p in order["sentence"]), order["under"]]
        placed = {k for row in rows for k in row}
        new = [k for k, a in self.design["areas"].items() if alive(a) and k not in placed]
        for key in new:
            beside, ties = self.beside.get(key), self.ties(key)
            home = next((r for r in rows if beside in r), None)
            if home is None:
                best = max(rows, key=lambda r: sum(ties.get(k, 0) for k in r))
                home = best if any(k in ties for k in best) else order["under"]
            home.insert(home.index(beside) + 1 if beside is not None and beside in home else len(home), key)
        if new:
            self.single("order", order)

    def ties(self, area: str) -> dict[str, int]:
        """How many links run between the points of this area and those of each other one."""
        points, out = self.design["points"], dict[str, int]()
        for link in self.design["links"].values():
            a, b = points[link["point"]], points[link["on"]]
            if alive(link) and alive(a) and alive(b) and (a["area"] == area) != (b["area"] == area):
                other = b["area"] if a["area"] == area else a["area"]
                out[other] = out.get(other, 0) + 1
        return out

    def doubt(self) -> None:
        """Why one point rests on another was written of both as they were: new words on either side put it in
        doubt, and she looks at it again."""
        was, now = self.before.get("points", {}), self.design["points"]
        came, comes = (sums.worked({"points": p}) for p in ({**now, **_there(was)}, now))
        reworded = {k for k in comes if k in came and came[k] != comes[k]}
        reworded |= {
            k for k, row in was.items() if row and any(row[f] != now[k][f] for f in ("name", "text"))
        }
        for key, link in list(self.design["links"].items()):
            touched = alive(link) and reworded & {link["point"], link["on"]}
            if touched and key not in self.reasoned and not link.get("stale"):
                self.put("links", key, {**link, "stale": True})

    def settle(self) -> None:
        """After every change: what rested on something taken out is shaken, a clash one of whose points is
        out is over, and an ordered page names every area that stands and none that left."""
        points = self.design["points"]
        self.doubt()
        out = {k for k, what in self.what.items() if what == "out"}
        if out:
            for link in self.design["links"].values():
                row = points[link["point"]]
                rests = link["on"] in out and alive(link)
                if rests and alive(row) and link["point"] not in self.what:
                    self.mark(link["point"], "shaken")
            order = copy.deepcopy(self.design["order"])
            if order is not None and out & set(self.design["areas"]):
                for part in order["sentence"]:
                    part["areas"] = [k for k in part["areas"] if k not in out]
                order["sentence"] = [p for p in order["sentence"] if p["areas"]]
                order["under"] = [k for k in order["under"] if k not in out]
                self.single("order", order if order["sentence"] else None)
        self.place()
        for key, clash in list(self.design["clashes"].items()):
            if clash["state"] == "open" and not (alive(points[clash["a"]]) and alive(points[clash["b"]])):
                self.put("clashes", key, {**clash, "state": "settled"})


def given(value: Any, ids: dict[str, str]) -> Any:
    """What is written about ids of a list, with the ids they were given."""
    if isinstance(value, dict):
        return {k: given(v, ids) for k, v in value.items()}
    if isinstance(value, list):
        return [given(v, ids) for v in value]
    if not isinstance(value, str):
        return value
    if value in ids or "p_" not in value:
        return ids.get(value, value)
    return _NAMED.sub(lambda m: ids.get(m[0], m[0]), value)  # a sum's rule, or a text with braces


def _there(before: dict[str, Any]) -> dict[str, Any]:
    """The rows as they were; one that was not there yet is out."""
    return {k: row or {"state": "out"} for k, row in before.items()}


def _figures(raw: Any) -> list[dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for f in raw if isinstance(raw, list) else []:
        key = f.get("key") if isinstance(f, dict) else None
        if not isinstance(key, str) or not sums.KEY.fullmatch(key):
            raise Unfit("a figure needs a key of small letters, such as rent")
        one: dict[str, Any] = {"key": key}
        n, day = f.get("n"), f.get("day")
        if type(n) in (int, float) and abs(n) < 1e15:
            one["n"] = n
        elif day is not None:
            try:
                one["day"] = date.fromisoformat(str(day)).isoformat()
            except ValueError:
                raise Unfit(f"the day of {key} is written 2027-03-31") from None
        elif n is not None:
            raise Unfit(f"the number of {key} is not a number")
        if unit := _maybe(f, "unit", UNIT_MAX):
            one["unit"] = unit
        out[key] = one
    if len(out) > FIGURES_MAX:
        raise Unfit(f"one point holds at most {FIGURES_MAX} figures")
    return list(out.values())


def _each(raw: Any) -> list[str] | None:
    """The names every part of a place should have, each once; None when nothing is said about it."""
    if not isinstance(raw, list):
        return None
    names = [" ".join(str(n).split())[:LAB_EACH_NAME_MAX] for n in raw]
    met: dict[str, str] = {}
    for n in names:
        met.setdefault(n.casefold(), n)  # of two that differ only in capitals the first is meant
    return [n for n in met.values() if n][:LAB_EACH_MAX]


def _sources(raw: Any) -> list[dict[str, str]]:
    out = []
    for s in raw if isinstance(raw, list) else []:
        if isinstance(s, dict) and str(s.get("url") or "").startswith(("https://", "http://")):
            out.append(
                {"url": str(s["url"])[:500], "title": " ".join(str(s.get("title") or "").split())[:200]}
            )
    return out[:5]


# --- a list of changes ----------------------------------------------------------------------------------


def apply(
    design: Design,
    changes: Iterable[Any],
    source: LabSourceOf,
    rev: int,
    *,
    basis_rev: int | None = None,
    settles: str | None = None,
    origin: LabOrigin | None = None,
    moved: Collection[str] = (),
) -> Applied:
    """The design with these changes, at revision `rev`. `basis_rev`: the revision they were written for;
    `settles`: the clash the person's answer was about, over once they answered; `origin`: whom a new point
    comes from, when the source does not say; `moved`: what the person's last steps changed or took out. A
    draft of hers may give a kept point new words when they follow from one of those (`follows`), and take
    one out that was only there for what they took out."""
    work = _Work(design, source, rev, basis_rev, origin, moved)
    dropped: list[dict[str, str]] = []
    listed = list(changes)
    for raw in listed[:LAB_CHANGES_MAX]:
        try:
            work.do(raw)
        except Unfit as e:
            dropped.append({"do": str(raw.get("do") if isinstance(raw, dict) else "")[:30], "why": str(e)})
    dropped += [{"do": "", "why": "one list holds too much"}] * len(listed[LAB_CHANGES_MAX:])
    clash = work.design["clashes"].get(settles) if settles else None
    if clash is not None and clash["state"] == "open":
        work.put("clashes", str(settles), {**clash, "state": "settled"})
    work.settle()
    changed: list[LabChanged] = [{"id": k, "what": w} for k, w in work.what.items()]
    return Applied(work.design, changed, work.before, dropped, work.ids)


def exact(
    design: Design,
    written: Iterable[tuple[Any, int | None]],
    source: LabSourceOf,
    rev: int,
    *,
    origin: LabOrigin | None = None,
) -> tuple[list[tuple[int, Any]], Applied]:
    """`apply`, each change with the revision it was written for, and beside it those that fit: each with its
    place in the list and its ids as the design has them, so it can be made later, apart from the others."""
    work = _Work(design, source, rev, None, origin)
    fits: list[tuple[int, Any]] = []
    dropped: list[dict[str, str]] = []
    listed = list(written)
    for n, (raw, basis_rev) in enumerate(listed[:LAB_CHANGES_MAX]):
        work.basis_rev = basis_rev
        try:
            change = work.exactly(raw)
            if change is None:
                continue
            work.do(change)
        except Unfit as e:
            dropped.append({"do": str(raw.get("do") if isinstance(raw, dict) else "")[:30], "why": str(e)})
            continue
        if change["do"].endswith("_add"):
            change["id"] = work.ids[str(change["id"])]
        if change.get("ways"):
            change["ways"] = given(change["ways"], work.ids)
        fits.append((n, change))
    dropped += [{"do": "", "why": "one list holds too much"}] * len(listed[LAB_CHANGES_MAX:])
    work.settle()
    changed: list[LabChanged] = [{"id": k, "what": w} for k, w in work.what.items()]
    return fits, Applied(work.design, changed, work.before, dropped, work.ids)


def keep(design: Design, ids: Iterable[str], rev: int, *, keep: bool) -> Applied:
    """The person keeps drafts, or leaves them out. An area's id means all of its drafts."""
    work = _Work(design, "keep", rev, None)
    points = work.design["points"]
    for key in dict.fromkeys(ids):
        area = work.design["areas"].get(key)
        mine = [k for k, p in points.items() if p["area"] == key and p["state"] == "draft"] if area else [key]
        for point in mine:
            row = points.get(point)
            if row is None or row["state"] != "draft":
                continue
            if keep:
                work.put("points", point, {**row, "state": "kept"})
                work.mark(point, "kept")
                work.keep_home(point)
            else:
                work.leave(point, "")
        if area is not None and area["state"] == "draft":
            if keep:
                work.put("areas", key, {**work.design["areas"][key], "state": "kept"})
                work.mark(key, "kept")
            else:
                work.put("areas", key, {**area, "state": "out", "why": ""})
                work.mark(key, "out")
    work.settle()
    return Applied(work.design, [{"id": k, "what": w} for k, w in work.what.items()], work.before)


def take_back(design: Design, before: Before) -> Design:
    """The design as it was before the round that left `before`. Rounds are taken back newest first."""
    out = copy.deepcopy(design)
    for name in MAPS:
        for key, row in before.get(name, {}).items():
            if row is None:
                out[name].pop(key, None)
            else:
                out[name][key] = copy.deepcopy(row)
    for name in SINGLES:
        if name in before:
            out[name] = copy.deepcopy(before[name])
    return out


def rows_of(was: Design, now: Design) -> Before:
    """What `was` holds wherever `now` differs from it: `take_back(now, rows_of(was, now))` is `was` again."""
    out: Before = {}
    for name in MAPS:
        for key in {**was[name], **now[name]}:
            if was[name].get(key) != now[name].get(key):
                out.setdefault(name, {})[key] = copy.deepcopy(was[name].get(key))
    for name in SINGLES:
        if was[name] != now[name]:
            out[name] = copy.deepcopy(was[name])
    return out


def mark_of(design: Design) -> str:
    """What tells whether a design still says what it said: its areas, points, open clashes and order."""
    points = [
        [k, p["name"], p["text"], p["area"], p.get("figures"), p.get("sum")]
        for k, p in design["points"].items()
        if alive(p)
    ]
    areas = [[k, a["name"], a["about"]] for k, a in design["areas"].items() if alive(a)]
    whole = [areas, points, open_clashes(design), design["order"], design["look"]]
    return hashlib.sha256(json.dumps(whole, sort_keys=True).encode()).hexdigest()[:16]


def open_clashes(design: Design) -> list[str]:
    return [k for k, x in design["clashes"].items() if x["state"] == "open"]


def doubted(design: Design) -> list[str]:
    """The ties whose reason was written before one of the two points got its words."""
    points = design["points"]
    return [
        key
        for key, x in design["links"].items()
        if alive(x) and x.get("stale") and alive(points[x["point"]]) and alive(points[x["on"]])
    ]


def touches(design: Design, changes: Iterable[Any]) -> list[str]:
    """The points of the design as it stands that these changes would change: what the canvas underlines."""
    points = design["points"]
    out: dict[str, None] = {}
    for c in changes:
        if not isinstance(c, dict):
            continue
        do = c.get("do")
        named: list[Any] = []
        if do in ("point_change", "point_move", "point_out"):
            named = [c.get("id")]
        elif do == "clash":
            named = [c.get("a"), c.get("b")]
        elif do == "area_out":
            named = [k for k, p in points.items() if p["area"] == c.get("id")]
        for key in named:
            if isinstance(key, str) and alive(points.get(key)):
                out[key] = None
    return list(out)

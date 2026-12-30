"""What a model wrote for a lab, as questions, drafts, ideas, scenes and changes (ADR 0101). Pure.

Every list of changes is tried, one change after another, on the design the call was given, through the one
door (`lab/changes.py`). What does not fit there is left out here, with its reason for the repair and the
log, so an option never carries a change that could not work when it was written. One bad option, idea or
change is left out and the rest stands. Whether it still fits when it lands is the session's to check.

Nothing in a lab draws a mark, so the marks of an answer are taken off before anything of it is read
(`lab/plain.py`)."""

from __future__ import annotations

import json
import re
from collections.abc import Collection
from dataclasses import dataclass, field
from typing import Any, get_args

from athena.calls import first_object, json_error
from athena.contracts import (
    LAB_POINT_NAME_MAX,
    LAB_STEPS_MAX,
    LAB_TEXT_MAX,
    LAB_WANTS_MAX,
    LabHitHow,
    LabNear,
    LabSheetKind,
    LabSource,
    LabSourceOf,
    LabStep,
    LabToolName,
)
from athena.lab import changes as lab
from athena.lab import sums
from athena.lab.changes import Design, alive, headline
from athena.lab.lists import homed, renamed, taken
from athena.lab.plain import LONG, cut, plain, plain_all, sentences, shortened

ASK_MAX = 200
SAYS_MAX = 300  # an option's meaning, a why, a because
LABEL_MAX = 70
ASKS_MAX = 4  # questions taken from one answer
OPTIONS_MIN, OPTIONS_MAX = 2, 4
IDEAS_ASKED_MAX = 4  # ideas taken from one answer when the person asked for some
REPLY_MAX = 320  # two full sentences; a longer reply ends after the last one that fits
TALK_MAX = 1200  # her turn in the talk: about a minute to read
WANT_MAX = 220
COUNTS_MAX = 160  # what all of it counts on, as she names it to herself
DECIDE_MAX = 100  # what the person wants to decide next, named in a line
NAME_MAX = 40  # a project's name, from her
SHEET_PARTS_MAX = 10
SHEET_LINE_MAX = 700
SHEET_MOST = 1000  # words of the page before she is asked to leave some out
SHEET_KINDS: tuple[LabSheetKind, ...] = get_args(LabSheetKind)
SHEET_NEEDS: tuple[LabSheetKind, ...] = ("sums", "checks", "steps", "wrong")

Change = dict[str, Any]
_NEAR: tuple[LabNear, ...] = get_args(LabNear)
_KEY = re.compile(r"[^a-z0-9_]+")


@dataclass
class Read:
    """One answer, read. `changes` are its drafts' or its words'."""

    asks: list[dict[str, Any]] = field(default_factory=list)
    changes: list[Change] = field(default_factory=list)
    ideas: list[dict[str, Any]] = field(default_factory=list)
    reply: str = ""
    #: What she wants to know, each a plain question, and what she says is ripe to decide.
    wants: list[str] = field(default_factory=list)
    fork: str = ""
    #: What her answer names as counted on and looked at by nobody.
    counts_on: str = ""
    #: Where the map goes with each sentence of it. Whether the ids are there is the session's to check.
    steps: list[LabStep] = field(default_factory=list)
    name: str = ""
    usable: bool = False
    #: What was wrong with it, in words the model can mend it by.
    problems: list[str] = field(default_factory=list)
    #: How many changes it held, and how many of them did not fit the design it was given.
    held: int = 0
    left_out: int = 0
    #: Of the person's words: they did not answer the question they were said to.
    still_open: bool = False
    #: The waiting questions that the person's words, or a step after they were written, settled or made
    #: pointless, by number from 1; of their words also what they wanted to decide, numbered after those.
    over: list[int] = field(default_factory=list)
    #: What to look up: each query as written, and the area it is for (empty: the person asked for it).
    look_up: list[tuple[str, str]] = field(default_factory=list)
    #: The scenes said for areas that had none.
    scenes: dict[str, str] = field(default_factory=dict)
    #: What the person wants to decide next: its question is written after this.
    decide: str = ""
    #: The ideas of hers that waited and that the person took, or refused, in their own words. `changes` are
    #: then what they said beside those, on the design as it is with the ones they took.
    took: list[str] = field(default_factory=list)
    refused: list[str] = field(default_factory=list)
    #: Of her answer: nothing they said belongs on the canvas; and how many ideas they asked for.
    nothing: bool = False
    ideas_asked: int = 0
    #: The page she wrote: `first` and `parts`, its numbers filled in.
    sheet: dict[str, Any] | None = None
    #: Of the tool beside the design: how each decision stands to the map, by its key.
    beside: dict[str, dict[str, Any]] = field(default_factory=dict)
    #: Of what they said: it brings something new that decisions in several areas have to answer for.
    wide: bool = False
    #: What something new touches: `says`, `ask`, `hits` and what it still needs, `new`.
    reach: dict[str, Any] | None = None
    #: Of the person's words: not all they asked for is in it, so it is asked for once more.
    short: bool = False


class _Bad(Exception):
    pass


# --- words -----------------------------------------------------------------------------------------------


def _line(value: Any, most: int, what: str) -> str:
    text = " ".join(value.split()) if isinstance(value, str) else ""
    if not text:
        raise _Bad(f"{what} is missing")
    if len(text) > most:
        raise _Bad(f"{what} has {len(text)} characters, at most {most}")
    return text


def _reply(value: Any, most: int = REPLY_MAX) -> str:
    """Her reply, cut to its first sentences when it is too long; empty when there is none."""
    return cut(plain(value[:LONG]), most) if isinstance(value, str) else ""


def _steps(value: Any, reply: str) -> list[LabStep]:
    """One for each sentence of her reply, in its order. What does not read is a step to nothing, so the ones
    after it stay with their sentences; none of it is a reason to ask her again."""
    out: list[LabStep] = []
    for raw in value[: min(LAB_STEPS_MAX, sentences(reply))] if isinstance(value, list) else []:
        row = raw if isinstance(raw, dict) else {}
        ids = row.get("ids")
        named = [k for k in ids if isinstance(k, str)] if isinstance(ids, list) else []
        near: LabNear = "near" if len(named) < 2 else "whole"
        near = next((n for n in _NEAR if n == row.get("near")), near)
        out.append({"ids": list(dict.fromkeys(named)), "near": near})
    return out


def _maybe(value: Any, most: int) -> str:
    """Words that may be left out, and are when they do not read."""
    text = " ".join(value.split()) if isinstance(value, str) else ""
    return text if len(text) <= most else ""


def _object(text: str, key: str, out: Read) -> dict[str, Any] | None:
    raw = first_object(text, key)
    if isinstance(raw, dict):
        return dict(plain_all(raw))
    out.problems.append(json_error(text) or f'the answer is not one JSON object with "{key}"')
    return None


# --- changes ---------------------------------------------------------------------------------------------


def fitting(
    design: Design,
    changes: Any,
    source: LabSourceOf,
    rev: int,
    out: Read,
    where: str,
    *,
    moved: Collection[str] = (),
) -> tuple[list[Change], Design]:
    """The changes that fit the design, one after another, and the design with them. `moved`: as in
    `lab.apply`."""
    if not isinstance(changes, list):
        out.problems.append(f"{where}: its changes are not a list")
        return [], design
    out.held += len(changes)
    listed = homed(design, changes)
    made = lab.apply(design, listed, source, rev, moved=moved)
    kept: list[Change] = listed
    if made.dropped:  # one of them does not fit: find which, each on what stands of the ones before it
        kept, made = [], lab.apply(design, [], source, rev)
        for change in listed:
            tried = lab.apply(design, [*kept, change], source, rev, moved=moved)
            if tried.dropped:
                out.left_out += 1
                do = str(change.get("do"))[:20] if isinstance(change, dict) else "a change"
                out.problems.append(f"{where}: {do}: {tried.dropped[0]['why']}")
            else:
                kept, made = [*kept, change], tried
    return [_ways(made.design, c, source, rev, out, where) for c in kept], made.design


def _ways(design: Design, change: Change, source: LabSourceOf, rev: int, out: Read, where: str) -> Change:
    """A clash with only the ways out that stand once it is open; without two of them it has none, and the
    daemon asks for its question."""
    if change.get("do") != "clash" or not change.get("ways"):
        return change
    ways = []
    for way in change["ways"] if isinstance(change["ways"], list) else []:
        if not isinstance(way, dict) or not _maybe(way.get("label"), LABEL_MAX):
            continue
        # a way out is the person's answer later, whoever wrote the clash
        fits, _ = fitting(design, way.get("changes"), "answer", rev, out, f"{where}, a way out")
        if fits:
            ways.append({**way, "changes": fits})
    bare = {k: v for k, v in change.items() if k != "ways"}
    return {**bare, "ways": ways} if len(ways) >= OPTIONS_MIN else bare


def _listed(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


def _numbers(value: Any) -> list[int]:
    return [n for n in value if type(n) is int] if isinstance(value, list) else []


def _scenes(raw: Any, design: Design) -> dict[str, str]:
    out: dict[str, str] = {}
    for key, value in raw.items() if isinstance(raw, dict) else []:
        if alive(design["areas"].get(key)) and (scene := _maybe(value, lab.LOOK_MAX)):
            out[key] = scene
    return out


def _ideas(raw: Any, design: Design, rev: int, most: int, out: Read) -> list[dict[str, Any]]:
    """The first `most` ideas that stand on this design, each in a name none had before."""
    known = {i["name"].casefold() for i in design["ideas"].values()}
    ideas: list[dict[str, Any]] = []
    for n, one in enumerate(raw[:most] if isinstance(raw, list) else [], 1):
        where = f"idea {n}"
        try:
            if not isinstance(one, dict):
                raise _Bad("it is not an idea")
            name = _line(one.get("name"), LAB_POINT_NAME_MAX, "its name")
            says = _line(one.get("text"), LAB_TEXT_MAX, "its text")
            if name.casefold() in known:
                raise _Bad(f"{name} was there before")
            fits, _ = fitting(design, one.get("changes"), "idea", rev, out, where)
            if not fits:
                raise _Bad("none of its changes fits the design")
        except _Bad as e:
            out.problems.append(f"{where}: {e}")
            continue
        known.add(name.casefold())
        ideas.append({"name": name, "text": says, "changes": fits})
    return ideas


def _judged(raw: Any, field_: str, design: Design, out: Read) -> list[str]:
    """The ideas that wait and that are named here by their keys. Her reply speaks of each, so one that is not
    there is asked about once more."""
    named = raw if isinstance(raw, list) else [raw] if raw else []
    keys = list(dict.fromkeys(str(k).strip() for k in named))
    waits = [k for k in keys if design["ideas"].get(k, {}).get("state") == "open"]
    for key in keys:
        if key not in waits:
            out.problems.append(f'"{field_}": none of your ideas that wait has the key {key[:40]}')
            out.short = True
    return waits


# --- the five answers ------------------------------------------------------------------------------------


def asks(
    text: str, design: Design, rev: int, clashes: Collection[str], missing: Collection[LabToolName] = ()
) -> Read:
    """The next questions. `clashes`: the open ones that wait for a question. `missing`: the tools one of
    them may be about."""
    out = Read()
    raw = _object(text, "asks", out)
    if raw is None:
        return out
    out.name = _maybe(raw.get("name"), NAME_MAX)
    out.over = _numbers(raw.get("over"))
    listed = raw["asks"] if isinstance(raw["asks"], list) else []
    if not listed:
        out.problems.append('"asks" holds no question')
    waiting = set(clashes)
    for n, one in enumerate(listed[:ASKS_MAX], 1):
        try:
            if isinstance(one, dict) and _opens(one):
                ask = _tool_ask(one, missing)
                missing = [t for t in missing if all(o.get("opens") != t for o in ask["options"])]
            else:
                ask = _ask(one, design, rev, waiting, out, f"question {n}")
        except _Bad as e:
            out.problems.append(f"question {n}: {e}")
            continue
        waiting.discard(ask.get("clash", ""))
        out.asks.append(ask)
    out.usable = bool(out.asks)
    return out


def _opens(raw: dict[str, Any]) -> list[Any]:
    """What the options of a question open, if any does."""
    options = raw.get("options")
    listed = options if isinstance(options, list) else []
    return [o["opens"] for o in listed if isinstance(o, dict) and o.get("opens")]


def _tool_ask(raw: dict[str, Any], missing: Collection[LabToolName]) -> dict[str, Any]:
    """The question whether to connect a tool: one option that opens its place, one that goes on without,
    and neither changes the design."""
    opens = _opens(raw)
    if len(opens) != 1 or opens[0] not in missing:
        raise _Bad("it is about a tool you may not ask about")
    listed = [o for o in raw["options"] if isinstance(o, dict)]
    if len(listed) != OPTIONS_MIN:
        raise _Bad(f"a question about a tool has {OPTIONS_MIN} options")
    options: list[dict[str, Any]] = []
    for n, one in enumerate(listed, 1):
        option = {
            "id": f"{_key(one.get('id')) or 'o'}_{n}",
            "label": _line(one.get("label"), LABEL_MAX, f"option {n}, its label"),
            "says": _maybe(one.get("says"), SAYS_MAX),
            "changes": [],
        }
        options.append({**option, "opens": opens[0]} if one.get("opens") else option)
    return {
        "kind": "tool",
        "ask": _line(raw.get("ask"), ASK_MAX, '"ask"'),
        "why": _maybe(raw.get("why"), SAYS_MAX),
        "options": options,
    }


def _ask(raw: Any, design: Design, rev: int, clashes: set[str], out: Read, where: str) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise _Bad("it is not a question")
    ask: dict[str, Any] = {
        "kind": "choice",
        "ask": _line(raw.get("ask"), ASK_MAX, '"ask"'),
        "why": _maybe(raw.get("why"), SAYS_MAX),
    }
    options: list[dict[str, Any]] = []
    listed = raw.get("options")
    for n, one in enumerate(listed[:OPTIONS_MAX] if isinstance(listed, list) else [], 1):
        try:
            options.append(_option(one, options, design, rev, out, f"{where}, option {n}"))
        except _Bad as e:
            out.problems.append(f"{where}, option {n}: {e}")
    if len(options) < OPTIONS_MIN:
        raise _Bad(f"it needs {OPTIONS_MIN} options that each do something of their own")
    ask["options"] = options
    does = {c["do"] for o in options for c in o["changes"]}
    if raw.get("clash") in clashes:
        ask |= {"kind": "clash", "clash": raw["clash"]}
    elif "order" in does:
        ask["kind"] = "order"
    elif "look" in does:
        ask["kind"] = "look"
    advise = next((o["id"] for o in options if o["id"] == _key(raw.get("advise"))), None)
    if advise is not None:
        ask["advise"] = advise
        if because := _maybe(raw.get("because"), SAYS_MAX):
            ask["because"] = because
    return ask


def _key(raw: Any) -> str:
    return _KEY.sub("_", str(raw or "").lower()).strip("_")[:40]


def _option(
    raw: Any, before: list[dict[str, Any]], design: Design, rev: int, out: Read, where: str
) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise _Bad("it is not an option")
    label = _line(raw.get("label"), LABEL_MAX, "its label")
    wanted = raw.get("changes") or []
    fits, _ = fitting(design, wanted, "answer", rev, out, where)
    if wanted and not fits:
        raise _Bad("none of its changes fits the design")
    same = json.dumps(fits, sort_keys=True)
    if any(json.dumps(o["changes"], sort_keys=True) == same for o in before):
        raise _Bad("it does the same as another option")
    key = _key(raw.get("id")) or f"o{len(before) + 1}"
    if any(o["id"] == key for o in before):
        key = f"{key}_{len(before) + 1}"
    option = {"id": key, "label": label, "says": _maybe(raw.get("says"), SAYS_MAX), "changes": fits}
    draw = _maybe(raw.get("draw"), lab.LOOK_MAX)
    if draw and any(c["do"] == "look" for c in fits):  # only a look is shown in a picture of its own
        option["draw"] = draw
    return option


def drafts(
    text: str,
    design: Design,
    rev: int,
    *,
    idea: bool = False,
    moved: Collection[str] = (),
    doubted: Collection[str] = (),
    clashes: Collection[str] = (),
    most: int | None = None,
) -> Read:
    """What she drafted, and `idea` when one was due. An empty answer is a right answer, but for the reasons
    she was to look at again (`doubted`): each gets new words, goes, or is said to hold; and the open clashes
    she was told of (`clashes`): each is over or said to hold. `moved`: as in `lab.apply`. `most`:
    she was told to draft no more points than this, so the first ones stand."""
    out = Read()
    raw = _object(text, "changes", out)
    if raw is None:
        return out
    out.usable = True
    wanted = raw["changes"] or []
    if most is not None and isinstance(wanted, list):
        wanted = _fewer(wanted, most)
    out.changes, made = fitting(design, wanted, "draft", rev, out, "drafts", moved=moved)
    holds = {str(k).replace(" ", "") for k in _listed(raw.get("holds"))}
    if left := [k for k in lab.doubted(made) if k in doubted and k not in holds]:
        out.problems.append(f"nothing is said of the reasons {', '.join(left)}")
        out.short = True
    if left := [k for k in lab.open_clashes(made) if k in clashes and k not in holds]:
        out.problems.append(f"nothing is said of the clashes {', '.join(left)}")
        out.short = True
    out.scenes = _scenes(raw.get("draw"), design)
    listed = raw.get("look_up")
    for one in listed if isinstance(listed, list) else []:
        area = one.get("for") if isinstance(one, dict) else None
        if isinstance(area, str) and alive(design["areas"].get(area)) and isinstance(one.get("query"), str):
            out.look_up.append((one["query"], area))
    out.ideas = _ideas(raw.get("ideas"), design, rev, 1 if idea else 0, out)
    return out


def _fewer(changes: list[Any], most: int) -> list[Any]:
    """The first `most` new points, without the ties and the areas only a later one of them needed."""
    adds = [c for c in changes if isinstance(c, dict) and c.get("do") == "point_add"]
    gone = {str(c.get("id")) for c in adds[most:]}
    homes = {str(c.get("area")) for c in adds[:most]}
    return [
        c
        for c in changes
        if not isinstance(c, dict)
        or not (
            c in adds[most:]
            or gone & {str(c.get(k)) for k in ("point", "on", "a", "b")}
            or (c.get("do") == "area_add" and str(c.get("id")) not in homes)
        )
    ]


def scenes(text: str, design: Design) -> Read:
    """What the pictures of some areas show. One it says nothing of is no fault of the answer's form: it is
    asked for another time."""
    out = Read()
    raw = _object(text, "draw", out)
    if raw is not None:
        out.usable = True
        out.scenes = _scenes(raw["draw"], design)
    return out


BESIDE_POINTS = 4
BESIDE_SAYS = 300
BESIDE_WORDS = 1200


def beside(text: str, design: Design, keys: Collection[str]) -> Read:
    """How each decision of `keys` stands to the map. One that reads ill is asked for again, and is left
    unread after that: nothing is guessed."""
    out = Read()
    raw = _object(text, "decisions", out)
    if raw is None:
        return out
    for row in _listed(raw["decisions"]):
        key = row.get("key") if isinstance(row, dict) else None
        if not isinstance(key, str) or key not in keys:
            continue
        points = [k for k in _listed(row.get("points")) if isinstance(k, str)]
        here = [k for k in dict.fromkeys(points) if alive(design["points"].get(k))][:BESIDE_POINTS]
        is_ = row.get("is")
        if is_ not in ("same", "differs", "missing"):
            out.problems.append(f'{key}: "is" must be same, differs or missing')
        elif is_ != "missing" and not here:
            out.problems.append(f"{key}: no point of the design is named, so it is missing or another point")
        else:
            kept: dict[str, Any] = {"is": is_, "points": [] if is_ == "missing" else here}
            if is_ == "differs":
                kept["says"] = cut(plain(str(row.get("says") or "")), BESIDE_SAYS)
                kept["words_here"] = _maybe(row.get("words"), BESIDE_WORDS)
                if not kept["says"]:
                    out.problems.append(f'{key}: "says" is missing')
                    continue
            out.beside[key] = kept
    if left := [k for k in keys if k not in out.beside]:
        out.problems.append(f"no usable answer for: {', '.join(left)}")
    out.usable, out.held, out.left_out = bool(out.beside), len(keys), len(left)
    return out


def words(text: str, design: Design, rev: int) -> Read:
    """What the person said, as changes, her reply, the ideas of hers they took or refused, those they asked
    for and what they want to decide next. A reply that changes nothing is right too: they may have asked
    something."""
    out = Read()
    raw = _object(text, "said", out)
    if raw is None:
        return out
    if not _spoken(raw, out):
        return out
    out.took = _judged(raw.get("took"), "took", design, out)
    out.refused = [k for k in _judged(raw.get("refused"), "refused", design, out) if k not in out.took]
    ideas = [design["ideas"][k] for k in out.took]
    base, theirs = taken(design, ideas, rev), [c for i in ideas for c in i["changes"]]
    wanted = raw.get("changes") or []
    if ideas and isinstance(wanted, list):  # one written again is the idea's own, and made with it
        wanted = renamed([c for c in wanted if c not in theirs], base.ids)
    out.changes, made = fitting(base.design, wanted, "words", rev, out, "changes")
    out.short = out.short or bool(out.left_out)
    offered = raw.get("ideas")
    if offered:  # on the design as their words leave it; one that does not stand is none of what they said
        left = out.left_out
        out.ideas = _ideas(offered, made, rev, IDEAS_ASKED_MAX, out)
        if not isinstance(offered, list):
            out.problems.append('"ideas" is not a list')
        out.short, out.left_out = out.short or not out.ideas, left
    offers = bool(out.ideas or out.decide or out.took or out.refused)
    # her reply says what she did: with nothing of it done it would not be true
    asked_for = wanted or offered or raw.get("took") or raw.get("refused")
    out.usable = bool(out.changes) or offers or not asked_for
    # they tell several things in one go, so only she can say whether the question was among them
    out.still_open = raw.get("still_open") is True or (offers and not out.changes)
    if wrong := sums.untrue(" ".join([out.reply, *out.wants]), made, sums.worked(made)):
        out.problems += [f'"said": {why}' for why in wrong]
        out.short = True
    out.steps = _steps(raw.get("steps"), out.reply)
    out.over = _numbers(raw.get("over"))
    out.look_up = _query(raw.get("look_up"))
    out.wide = _wide(raw, out)
    return out


def _wide(raw: dict[str, Any], out: Read) -> bool:
    return raw.get("wide") is True and any(c["do"] == "point_add" for c in out.changes)


def _spoken(raw: dict[str, Any], out: Read) -> bool:
    """What every answer of hers in words has: the answer, what she wants to know, what is ripe, the name."""
    out.reply = _reply(raw["said"], TALK_MAX)
    if not out.reply:
        out.problems.append('"said" is missing')
        return False
    asked = [w for x in _listed(raw.get("wants")) if (w := _maybe(x, WANT_MAX))]
    out.wants = list(dict.fromkeys(asked))[:LAB_WANTS_MAX]
    out.name = _maybe(raw.get("name"), NAME_MAX)
    fork, decide = raw.get("fork"), raw.get("decide")
    out.fork = shortened(" ".join(fork.split()), DECIDE_MAX) if isinstance(fork, str) else ""
    out.decide = shortened(" ".join(decide.split()), DECIDE_MAX) if isinstance(decide, str) else ""
    return True


def _query(raw: Any) -> list[tuple[str, str]]:
    """What they asked to have looked up: one, whatever form it came in."""
    if isinstance(raw, list):
        raw = raw[0] if raw else None
    if isinstance(raw, dict):
        raw = raw.get("query")
    return [(raw, "")] if isinstance(raw, str) and raw.strip() else []


def talk(text: str, design: Design, rev: int) -> Read:
    """Her answer to the person, without what it changes (`onto`): that is written after it."""
    out = Read()
    raw = _object(text, "said", out)
    if raw is None or not _spoken(raw, out):
        return out
    out.usable = True
    out.took = _judged(raw.get("took"), "took", design, out)
    out.refused = [k for k in _judged(raw.get("refused"), "refused", design, out) if k not in out.took]
    made = taken(design, [design["ideas"][k] for k in out.took], rev).design
    n = raw.get("ideas")
    out.ideas_asked = min(n, IDEAS_ASKED_MAX) if type(n) is int and n > 0 else 0
    out.nothing = raw.get("nothing") is True and not out.ideas_asked
    offers = bool(out.ideas_asked or out.decide or out.took or out.refused)
    out.still_open = raw.get("still_open") is True or (offers and out.nothing)
    if wrong := sums.untrue(" ".join([out.reply, *out.wants]), made, sums.worked(made)):
        out.problems += [f'"said": {why}' for why in wrong]
        out.short = True
    out.steps = _steps(raw.get("steps"), out.reply)
    out.over = _numbers(raw.get("over"))
    out.look_up = _query(raw.get("look_up"))
    out.counts_on = _maybe(raw.get("counts_on"), COUNTS_MAX)
    return out


def onto(text: str, design: Design, rev: int, ideas: int = 0) -> Read:
    """What the person said, as changes, and as many `ideas` as they asked for. Nothing at all is an answer
    too; changes none of which fits is none."""
    out = Read()
    raw = _object(text, "changes", out)
    if raw is None:
        return out
    wanted = raw["changes"] or []
    out.changes, made = fitting(design, wanted, "put", rev, out, "changes")
    out.short = bool(out.left_out)
    if ideas:
        left = out.left_out
        out.ideas = _ideas(raw.get("ideas"), made, rev, ideas, out)
        out.short, out.left_out = out.short or not out.ideas, left
    out.usable = bool(out.changes or out.ideas) or not (wanted or ideas)
    out.wide = _wide(raw, out)
    return out


REACH_MAX = 40  # points one new thing is said to touch
REACH_WHY = 200
REACH_SAYS = 300


def reach(text: str, design: Design, new: Collection[str]) -> Read:
    """What something new touches. `new`: the ids of what it brings, which are not in `design`. A hit that
    names no point there, or has no reason, is left out and asked for again."""
    out = Read()
    raw = _object(text, "hits", out)
    if raw is None:
        return out
    hits: dict[str, dict[str, Any]] = {}
    listed = _listed(raw["hits"])
    for row in listed:
        key = str(row.get("id")) if isinstance(row, dict) else ""
        if not alive(design["points"].get(key)):
            out.problems.append(f"hits: {key[:40] or 'one'} is no point of the design")
            continue
        why, how = cut(plain(str(row.get("why") or "")), REACH_WHY), row.get("how")
        if how not in get_args(LabHitHow) or not why:
            out.problems.append(f'hits: {key} needs a "how" of the four and a "why"')
            continue
        hits.setdefault(key, {"id": key, "how": how, "why": why, "by": str(row.get("by"))})
    fresh: list[dict[str, Any]] = []
    known = {k for name in ("areas", "points") for k, x in design[name].items() if alive(x)} | set(new)
    for row in _listed(raw.get("new")):
        one = (
            {k: str(row.get(k) or "").strip() for k in ("id", "under", "name", "text")}
            if isinstance(row, dict)
            else {}
        )
        if not all(one.values()) or not one or one["under"] not in known:
            out.problems.append('new: each needs "id", "name", "text", and "under" with an id that is there')
            continue
        known.add(one["id"])
        named = headline(plain(one["name"]))
        fresh.append({**one, "name": named, "text": plain(one["text"]), "open": row.get("open") is True})
    says = cut(plain(str(raw.get("says") or "")), REACH_SAYS)
    if not says:
        out.problems.append('"says" is missing')
    found = {"says": says, "ask": cut(plain(str(raw.get("ask") or "")), REACH_WHY), "new": fresh}
    out.reach = {**found, "hits": list(hits.values())[:REACH_MAX]}
    out.held, out.left_out = len(listed), len(listed) - len(hits)
    out.usable = bool(says) and (bool(hits) or not listed)
    return out


def sheet(text: str, design: Design, sentence: str, told: Collection[str]) -> Read:
    """The page. It needs the kinds nobody can act without, every number of it has to stand somewhere, and it
    has to be a page: what fails is asked for once more, and then it stands as it is. `told`: all that was
    said."""
    out = Read()
    raw = _object(text, "parts", out)
    if raw is None:
        return out
    parts = []
    for one in _listed(raw["parts"])[:SHEET_PARTS_MAX]:
        row = one if isinstance(one, dict) else {}
        lines = [x for line in _listed(row.get("lines")) if (x := _maybe(line, SHEET_LINE_MAX))]
        name, kind = _maybe(row.get("name"), LABEL_MAX), row.get("kind")
        if name and lines:
            parts.append({"kind": kind if kind in SHEET_KINDS else "more", "name": name, "lines": lines})
    first = _reply(raw.get("first"), SHEET_LINE_MAX)
    if not first or not parts:
        out.problems.append('"first" and "parts" with their lines are needed')
        return out
    out.usable = True
    whole = [first, *(line for p in parts for line in p["lines"])]
    now, sep = sums.worked(design), sums.style(design, sentence)
    out.problems += sums.untrue(" ".join(whole), design, now)
    if lacks := [k for k in SHEET_NEEDS if all(p["kind"] != k for p in parts)]:
        out.problems.append(f"there is no part of the kind {', '.join(lacks)}")
    n = sum(len(x.split()) for x in whole)
    if n > SHEET_MOST:
        out.problems.append(f"it has {n} words, at most {SHEET_MOST}: leave out what weighs least")
    comes = [sums.number(w["n"], "") for w in now.values() if "n" in w]
    known = sums.numbers(
        " ".join([*told, *comes, *(sums.number(w["gap"], "") for w in now.values() if "gap" in w)])
    )
    out.problems += [
        f"a number in this stands nowhere in the design and was never said: {x}"
        for x in sums.nowhere(" ".join(whole), design, known, large=True)
    ]
    out.short, out.left_out = bool(out.problems), len(out.problems)

    def filled(line: str) -> str:
        return sums.filled(line, design, now, sep)

    out.sheet = {
        "first": filled(first),
        "parts": [{**p, "lines": [filled(x) for x in p["lines"]]} for p in parts],
    }
    return out


def pages(text: str, design: Design, rev: int, read: list[LabSource]) -> Read:
    """What the pages say to the design. `read`: the pages that were really read, in the order they were
    told; a point names them by number, and nothing else counts as its source, whatever a page says of
    itself. It only adds points, and links and clashes of those."""
    out = Read()
    raw = _object(text, "changes", out)
    if raw is None:
        return out
    out.reply = _reply(raw.get("said"))
    wanted = raw["changes"] or []
    if not isinstance(wanted, list):
        out.problems.append('"changes" is not a list')
        return out
    changes = [c for one in wanted if (c := _of_page(one, read, out)) is not None]
    new = {_point(c.get("id")) for c in changes if c["do"] == "point_add"}
    stand = []
    for c in changes:
        if c["do"] == "link" and _point(c.get("point")) not in new:
            _left(out, "a link goes from your new point to a kept one")
        elif c["do"] == "clash" and new.isdisjoint((_point(c.get("a")), _point(c.get("b")))):
            _left(out, "one of the two in a clash is your new point")
        else:
            stand.append(c)
    out.changes, _ = fitting(design, stand, "page", rev, out, "changes")
    # nothing in it, said plainly, is an answer; all of it unfit is none
    out.usable = bool(out.changes) or not wanted
    return out


def _left(out: Read, why: str) -> None:
    out.held += 1
    out.left_out += 1
    out.problems.append(f"changes: {why}")


def _point(raw: Any) -> str:
    return _KEY.sub("_", str(raw or "").lower()).strip("_").removeprefix("p_")


def _of_page(raw: Any, read: list[LabSource], out: Read) -> Change | None:
    """One change as a page may bring it, its sources the pages that were read; None when it may not."""
    do = raw.get("do") if isinstance(raw, dict) else None
    if do not in ("point_add", "link", "clash"):
        _left(out, "you add only point_add, link and clash")
        return None
    if do == "link":
        return dict(raw)
    if do == "clash":  # how it is settled is asked by her, not by what a page says
        return {k: v for k, v in raw.items() if k not in ("ask", "ways")}
    named = raw.get("pages")
    numbers = [int(n) for n in named if str(n).isdigit()] if isinstance(named, list) else []
    sources = [read[n - 1] for n in dict.fromkeys(numbers) if 1 <= n <= len(read)]
    if not sources:
        _left(out, 'a point needs "pages": the numbers of the pages that say it')
        return None
    return {**{k: v for k, v in raw.items() if k != "pages"}, "sources": sources}

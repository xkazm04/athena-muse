"""What a model wrote for a lab, as questions, drafts, ideas and changes (ADR NEXT-a). Pure.

Every list of changes is tried, one change after another, on the design the call was given, through the one
door (`lab/changes.py`). What does not fit there is left out here, with its reason for the repair and the
log, so an option never carries a change that could not work when it was written. One bad option, idea or
change is left out and the rest stands. Whether it still fits when it lands is the session's to check."""

from __future__ import annotations

import json
import re
from collections.abc import Collection, Iterable
from dataclasses import dataclass, field
from typing import Any

from athena.contracts import LAB_POINT_NAME_MAX, LAB_TEXT_MAX, LabSourceOf
from athena.drafts.author import first_object, json_error
from athena.lab import changes as lab
from athena.lab.changes import Design, alive

ASK_MAX = 200
SAYS_MAX = 300  # an option's meaning, a why, a because
LABEL_MAX = 70
ASKS_MAX = 4  # questions taken from one answer
OPTIONS_MIN, OPTIONS_MAX = 2, 4
IDEAS_MAX = 2
REPLY_MAX = 600
NAME_MAX = 40  # a project's name, from her

Change = dict[str, Any]
_KEY = re.compile(r"[^a-z0-9_]+")


@dataclass
class Read:
    """One answer, read. `changes` are its drafts' or its words'."""

    asks: list[dict[str, Any]] = field(default_factory=list)
    changes: list[Change] = field(default_factory=list)
    ideas: list[dict[str, Any]] = field(default_factory=list)
    reply: str = ""
    name: str = ""
    usable: bool = False
    #: What was wrong with it, in words the model can mend it by.
    problems: list[str] = field(default_factory=list)
    #: How many changes it held, and how many of them did not fit the design it was given.
    held: int = 0
    left_out: int = 0
    #: Of the person's words: they did not answer the question they were said to.
    still_open: bool = False
    #: Of the person's words: the waiting questions they settled or made pointless, by number from 1.
    over: list[int] = field(default_factory=list)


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


def _maybe(value: Any, most: int) -> str:
    """Words that may be left out, and are when they do not read."""
    text = " ".join(value.split()) if isinstance(value, str) else ""
    return text if len(text) <= most else ""


def _object(text: str, key: str, out: Read) -> dict[str, Any] | None:
    raw = first_object(text, key)
    if isinstance(raw, dict):
        return raw
    out.problems.append(json_error(text) or f'the answer is not one JSON object with "{key}"')
    return None


# --- changes ---------------------------------------------------------------------------------------------


def homed(design: Design, changes: Iterable[Any]) -> list[Any]:
    """The changes with an area that is there already taken as that area. Two questions written side by side
    often add the same one: the second is no fault, and what it puts there belongs to the first."""
    here = {a["name"].casefold(): k for k, a in design["areas"].items() if alive(a)}
    same: dict[str, str] = {}  # an area's id as written, without its "a_" -> the area that is there
    out: list[Any] = []
    for c in changes:
        if not isinstance(c, dict):
            out.append(c)
            continue
        if c.get("do") == "area_add" and isinstance(c.get("name"), str):
            there = here.get(" ".join(c["name"].split()).casefold())
            if there is not None:
                same[_bare(c.get("id"))] = there
                continue
        moved = {k: same[_bare(c[k])] for k in ("area", "beside") if _bare(c.get(k)) in same}
        out.append({**c, **moved} if moved else c)
    return out


def _bare(raw: Any) -> str:
    return _KEY.sub("_", str(raw or "").lower()).strip("_").removeprefix("a_")


def fitting(
    design: Design, changes: Any, source: LabSourceOf, rev: int, out: Read, where: str
) -> tuple[list[Change], Design]:
    """The changes that fit the design, one after another, and the design with them."""
    if not isinstance(changes, list):
        out.problems.append(f"{where}: its changes are not a list")
        return [], design
    out.held += len(changes)
    listed = homed(design, changes)
    made = lab.apply(design, listed, source, rev)
    kept: list[Change] = listed
    if made.dropped:  # one of them does not fit: find which, each on what stands of the ones before it
        kept, made = [], lab.apply(design, [], source, rev)
        for change in listed:
            tried = lab.apply(design, [*kept, change], source, rev)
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


# --- the three answers -----------------------------------------------------------------------------------


def asks(text: str, design: Design, rev: int, clashes: Collection[str]) -> Read:
    """The next questions. `clashes`: the open ones that wait for a question."""
    out = Read()
    raw = _object(text, "asks", out)
    if raw is None:
        return out
    out.name = _maybe(raw.get("name"), NAME_MAX)
    listed = raw["asks"] if isinstance(raw["asks"], list) else []
    if not listed:
        out.problems.append('"asks" holds no question')
    waiting = set(clashes)
    for n, one in enumerate(listed[:ASKS_MAX], 1):
        try:
            ask = _ask(one, design, rev, waiting, out, f"question {n}")
        except _Bad as e:
            out.problems.append(f"question {n}: {e}")
            continue
        waiting.discard(ask.get("clash", ""))
        out.asks.append(ask)
    out.usable = bool(out.asks)
    return out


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
    if draw := _maybe(raw.get("draw"), lab.LOOK_MAX):
        option["draw"] = draw
    return option


def drafts(text: str, design: Design, rev: int) -> Read:
    """What she drafted, and her ideas. An empty answer is a right answer."""
    out = Read()
    raw = _object(text, "changes", out)
    if raw is None:
        return out
    out.usable = True
    out.changes, _ = fitting(design, raw["changes"] or [], "draft", rev, out, "drafts")
    known = {i["name"].casefold() for i in design["ideas"].values()}
    listed = raw.get("ideas")
    for n, one in enumerate(listed[:IDEAS_MAX] if isinstance(listed, list) else [], 1):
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
        out.ideas.append({"name": name, "text": says, "changes": fits})
    return out


def words(text: str, design: Design, rev: int) -> Read:
    """What the person said, as changes, and her reply. A reply that changes nothing is right too: they may
    have asked something."""
    out = Read()
    raw = _object(text, "said", out)
    if raw is None:
        return out
    try:
        out.reply = _line(raw.get("said"), REPLY_MAX, '"said"')
    except _Bad as e:
        out.problems.append(str(e))
        return out
    wanted = raw.get("changes") or []
    out.changes, _ = fitting(design, wanted, "words", rev, out, "changes")
    # her reply says what she did: with nothing of it done it would not be true
    out.usable = bool(out.changes) or not wanted
    out.still_open = not out.changes and raw.get("still_open") is True
    over = raw.get("over")
    out.over = [n for n in over if type(n) is int] if isinstance(over, list) and out.changes else []
    return out

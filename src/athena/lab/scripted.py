"""The scripted engine's answers in a lab (ADR NEXT-a): questions, drafts, words and what pages say by rule,
deterministic and marked simulated. The engine recognises the calls by their headings (lab/prompts.py); what
it answers is read and checked like a model's (lab/reading.py). It cannot search or draw itself: a scene and a
thing to look up are named only where the call offers them."""

from __future__ import annotations

import json
import re
from typing import Any

from athena.lab.prompts import ASKS_HEADING, DRAFTS_HEADING, PAGES_HEADING, WORDS_HEADING

MARK = "(Simulated)"
_AREA = re.compile(r'^AREA (\S+) "(.*?)"', re.M)
_POINT = re.compile(r"^  (p_\S+) \[(kept|draft)\] (.+?)(?: \(found on a page\)|: .*)?$", re.M)
_CLASH = re.compile(r"^(c_\d+): (p_\S+) against (p_\S+): ", re.M)
_WANTED = re.compile(r"^Write (?:the )?(\d) question", re.M)
_ABOUT = re.compile(r"is about the clash (c_\d+)")
_SAYS = re.compile(r"^THE PERSON SAYS: (\".*\")$", re.M)
_POINTS_AT = re.compile(r"^They point at: (\S+)", re.M)
_ASKED = re.compile(
    r'^(?:You asked |\d+\. )?"', re.M
)  # every question told or waiting: a number for the next one

_FOR = re.compile(r"for the area (a_\S+)")
_BARE = re.compile(r"^These have no scene yet: (a_\S+)", re.M)
_DRAWS, _LOOKS_UP = "\nPICTURES\n", 'add "look_up"'

#: What a design could hold beside what is there, one after another.
_SECTIONS = ("Who comes", "What they do", "What it takes", "What it costs", "Who looks after it", "The start")
_CARDS_IN_ORDER = 3


def _free(names: list[str], base: str, n: int = 1) -> str:
    """`base` with the first number from `n` on that is not taken."""
    taken = {x.casefold() for x in names}
    while f"{base} {n}".casefold() in taken:
        n += 1
    return f"{base} {n}"


def _point(key: str, area: str, name: str) -> dict[str, Any]:
    text = f"{MARK} A decision made by rule, to show how a point reads."
    return {"do": "point_add", "id": key, "area": area, "name": name, "text": text}


def _area(key: str, name: str, about: str, user: str) -> dict[str, Any]:
    row = {"do": "area_add", "id": key, "name": name, "about": about}
    return {**row, "draw": f"{MARK} A quiet place for: {name}"} if _DRAWS in user else row


def _option(key: str, label: str, changes: list[dict[str, Any]]) -> dict[str, Any]:
    return {"id": key, "label": label, "says": f"{MARK} What it gives and what it costs.", "changes": changes}


def _clash_ask(clash: str, a: str, b: str) -> dict[str, Any]:
    def way(key: str) -> list[dict[str, Any]]:
        return [{"do": "point_change", "id": key, "text": f"{MARK} It gives way to the other point."}]

    options = [
        _option("first", "The first gives way", way(a)),
        _option("second", "The second gives way", way(b)),
    ]
    why = f"{MARK} Both cannot hold."
    return {"ask": f"{MARK} Which of the two gives way?", "why": why, "clash": clash, "options": options}


def asks(user: str) -> dict[str, Any]:
    areas, points = _AREA.findall(user), [name for _, _, name in _POINT.findall(user)]
    wanted, asked = _WANTED.search(user), len(_ASKED.findall(user))
    told = _ABOUT.search(user)
    out: list[dict[str, Any]] = []
    for key, a, b in _CLASH.findall(user):
        if told and key == told.group(1):
            out.append(_clash_ask(key, a, b))
    sections = [s for s in _SECTIONS if s.casefold() not in {name.casefold() for _, name in areas}]
    for n in range(asked + 1, asked + 1 + int(wanted.group(1) if wanted else 1) - len(out)):
        if len(areas) >= _CARDS_IN_ORDER and "have not proposed one" in user and not out:
            keys = [key for key, _ in areas]
            sentence = [
                {"words": "It begins", "areas": keys[:1]},
                {"words": "and goes on", "areas": keys[1:]},
            ]
            yes = _option("yes", "Yes, in this order", [{"do": "order", "sentence": sentence, "under": []}])
            ask = {"ask": f"{MARK} Shall the cards stand in this order?", "why": f"{MARK} There are enough."}
            out.append({**ask, "options": [yes, _option("later", "Not yet", [])], "advise": "yes"})
            continue
        section = sections[(n - 1) % len(sections)] if sections else ""
        here = "a_new" if section else areas[-1][0]
        opened = [_area(here, section, f"{MARK} A section", user)] if section else []
        options = [
            _option(size, label, [*opened, _point(f"{size}_{n}", here, _free(points, label, n))])
            for size, label in (("small", "Kept small"), ("large", "Made large"))
        ]
        about = section.lower() or areas[-1][1]
        ask = {"ask": f"{MARK} Question {n}: small or large, for {about}?", "why": f"{MARK} It is by rule."}
        out.append({**ask, "options": options, "advise": "small", "because": f"{MARK} It is by rule."})
    return {"asks": out}


def drafts(user: str) -> dict[str, Any]:
    """One draft in the first area named, resting on its first kept point, while the design holds none."""
    points, areas = _POINT.findall(user), _AREA.findall(user)
    kept = [key for key, state, _ in points if state == "kept"]
    if not areas or not kept or any(state == "draft" for _, state, _ in points):
        return {"changes": [], "ideas": []}
    named = re.search(r"^Draft for these areas: (\S+)", user, re.M)
    name = _free([n for _, _, n in points], "A draft of hers")
    draft = _point("draft", named.group(1) if named else areas[0][0], name)
    link = {"do": "link", "point": "p_draft", "on": kept[0], "why": f"{MARK} It follows from it."}
    out: dict[str, Any] = {"changes": [draft, link], "ideas": []}
    if _LOOKS_UP in user.lower() and "Looked up already" not in user:
        out["look_up"] = [{"query": "how sections are usually made", "for": draft["area"]}]
    if bare := _BARE.search(user):
        out["draw"] = {bare.group(1): f"{MARK} A quiet place"}
    return out


def pages(user: str) -> dict[str, Any]:
    """One find from the first page, where it was looked up for, else in the last area."""
    points, areas = _POINT.findall(user), [key for key, _ in _AREA.findall(user)]
    reply = f"{MARK} I read what I found."
    if not areas:
        return {"said": reply, "changes": []}
    area = m.group(1) if (m := _FOR.search(user)) and m.group(1) in areas else areas[-1]
    find = _point("find", area, _free([n for _, _, n in points], "Found on a page"))
    return {"said": reply, "changes": [{**find, "pages": [1]}]}


def words(user: str) -> dict[str, Any]:
    """What the person said, kept as a point where they pointed, else in the last area."""
    said = json.loads(m.group(1)) if (m := _SAYS.search(user)) else ""
    areas, points = [key for key, _ in _AREA.findall(user)], _POINT.findall(user)
    at = m.group(1) if (m := _POINTS_AT.search(user)) else ""
    name = _free([n for _, _, n in points], "In your words")
    text = f"{MARK} {' '.join(said.split())}"[:600]
    reply = f"{MARK} I kept what you said as a point."
    if at.startswith("p_"):
        return {"said": reply, "changes": [{"do": "point_change", "id": at, "text": text}]}
    opened = [] if areas else [_area("a_words", "Your words", "What you said", user)]
    area = at or (areas[-1] if areas else "a_words")
    if _LOOKS_UP in user and (m := re.match(r"look up (.+)", " ".join(said.split()), re.I)):
        return {"said": f"{MARK} I look it up.", "changes": [], "look_up": m.group(1)}
    return {"said": reply, "changes": [*opened, {**_point("words", area, name), "text": text}]}


def answer(system: str, user: str) -> str | None:
    """The JSON a lab's call is answered with, or None when the call is not a lab's."""
    made_by = {ASKS_HEADING: asks, DRAFTS_HEADING: drafts, WORDS_HEADING: words, PAGES_HEADING: pages}
    for heading, made in made_by.items():
        if system.startswith(heading):
            return json.dumps(made(user), ensure_ascii=False)
    return None

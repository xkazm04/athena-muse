"""The scripted engine's answers in a build-up (ADR 0091): a golden path replayed, deterministic and
labelled simulated. The engine recognises the two calls by their headings (reading.py), as it does a
twin's; whatever it answers still passes the same door as a model's plan."""

from __future__ import annotations

import json
import re
from typing import Any

from athena.buildup import golden
from athena.buildup.reading import (
    GOLDEN_LINE,
    KEEP_KEY,
    PLAN_HEADING,
    SOFTWARE_HEADING,
    WORDS_HEADING,
)
from athena.contracts import BUILDUP_TITLE_MAX

_OPTION = re.compile(r"^- ([a-z][a-z0-9_-]*): (.+?)( \[locked: .*\])?$", re.M)
_MANY = re.compile(r"^Kind: \w+ \(one or more values\)", re.M)  # reading.words_messages
#: Words that say nothing about which option is meant.
_EMPTY = frozenset(
    ["the", "and", "for", "you", "your", "that", "this", "with", "not", "are", "was", "have", "has"]
)
_TELLS = re.compile(r"(.{2,60}?) (?:(?:is|are|was|were)(?: on)?|on|have|has|costs?|do|does) (.+)", re.I)
_WORD = re.compile(r"[a-z0-9]+")
#: A wish for software, by its words: "I want a small app", "build me a website", "change our app".
_SOFTWARE = re.compile(
    r"\b(?:build|make|create|write|code|develop|program|change|extend|want|need|like)(?: me| us)?"
    r" (an?|my|our|the) ((?:(?!(?:for|of|about|to|with|on|in|and|or)\b)[\w-]+ ){0,3}"
    r"(?:app|website|script|browser extension|video game))\b",
    re.I,
)


def _words(text: str) -> set[str]:
    return {w for w in _WORD.findall(text.casefold()) if len(w) > 2 and w not in _EMPTY}


def plan(system: str, sentence: str) -> dict[str, Any]:
    """The golden path the sentence tells (or, growing a replayed project, its earlier path), else the
    generic plan; a grown replay keeps every earlier answer but the outcome's: a new round, a new goal. A
    sentence no path tells that asks for software is answered so, where that is asked (ADR 0104)."""
    grows = next(
        (line[len(GOLDEN_LINE) :].strip() for line in system.splitlines() if line.startswith(GOLDEN_LINE)), ""
    )
    path = golden.by_id(grows) if grows else golden.find(sentence)
    if path is None and SOFTWARE_HEADING in system and (wish := _SOFTWARE.search(sentence)) is not None:
        name = " ".join(wish.group(2).split())[:BUILDUP_TITLE_MAX].strip()
        return {
            "reading": f"(Simulated) By its words you want software: {name}.",
            "software": {
                "name": name[0].upper() + name[1:],
                "new": wish.group(1).lower() in ("a", "an"),
            },
        }
    if path is None:
        out = golden.generic(sentence)
        out["reading"] = (
            "(Simulated) No golden path tells this one, so I keep it small: what you get, where I read, "
            "and what happens after."
        )
        return out
    out = golden.draft(path)
    out["reading"] = f"(Simulated) This is golden path {path['n']}, told for {path['persona']}."
    if grows:
        out[KEEP_KEY] = [q["id"] for q in out["questions"] if q["module"] != "outcome"]
        out["request"] = " ".join(sentence.split())[:600] or out["request"]
    return out


def facts(said: str) -> list[dict[str, str]]:
    """Each sentence as one fact, named by what stands before its verb: "The concert is on 5 February"."""
    out = []
    for sentence in (x.strip(" .!?") for x in re.split(r"(?<=[.!?])\s+", said)):
        found = _TELLS.match(sentence)
        if found is not None:
            what, value = found.group(1), found.group(2)
        else:
            what, value = " ".join(sentence.split()[:4]), sentence
        if value.strip():
            out.append({"what": what, "value": value})
    return out


def words(system: str, said: str) -> dict[str, Any]:
    """The option whose label shares most words with what the person said (several, for a question of
    several values), or none; and what they told, sentence by sentence."""
    many = _MANY.search(system) is not None
    heard = _words(said)
    scored = [
        (len(heard & _words(label)), value, label)
        for value, label, locked in _OPTION.findall(system)
        if not locked
    ]
    hits = [s for s in scored if s[0] > 0]
    values = [v for _, v, _ in hits] if many else [max(hits, key=lambda s: s[0])[1]] if hits else []
    labels = {v: label for _, v, label in scored}
    shown = ", ".join(labels[v] for v in values)
    line = f"(Simulated) I read that as: {shown}." if shown else "(Simulated) I kept what you told me."
    return {"values": values, "line": line, "heard": facts(said), "open": not values}


def answer(system: str, user: str) -> str | None:
    """The JSON a build-up call is answered with, or None when the call is not a build-up's."""
    if PLAN_HEADING in system:
        return json.dumps(plan(system, user), ensure_ascii=False)
    if WORDS_HEADING in system:
        return json.dumps(words(system, user), ensure_ascii=False)
    return None

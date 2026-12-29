"""What a model answered, taken value by value (ADR 0192). Pure: whatever is not in a list, not text, or
not asked for is dropped, and nothing of it reaches the making or the person."""

from __future__ import annotations

from collections.abc import Collection, Mapping
from dataclasses import dataclass, field
from typing import Any, Literal, cast, get_args

from athena.athenas.strict import text_of
from athena.calls import first_object, json_error
from athena.contracts import MAKING_WHO_MAX, MAKING_WORDS_MAX, MakingField
from athena.lab.plain import cut, plain
from athena.makings.prompts import REPLY_MAX
from athena.recipes.format import FIELDS, FIXED

ASKABLE = frozenset({*FIELDS, "who"}) - frozenset(FIXED)


@dataclass(frozen=True)
class Heard:
    """The person's words, read. `chosen`: a value, or None for a field that is open again."""

    reply: str
    chosen: dict[MakingField, str | None] = field(default_factory=dict)
    who: str | None = None  # None: not touched; "": hers to decide
    look: str = ""
    ask: str | None = None
    draw: bool = False
    begins: int | None = None  # the number of the picture they speak of
    wish: str = ""


#: What the second look finds: nothing against it, somebody real or known, a sexual picture.
Verdict = Literal["fine", "known", "sexual"]
_VERDICTS = get_args(Verdict)


@dataclass(frozen=True)
class Looked:
    """The second look before a round."""

    who: Verdict
    wish: Verdict
    words: str
    stuff: bool = False  # the wish asked for another material, and `words` has it no more


def line(value: Any, most: int) -> str:
    """One line of plain text out of an answer; "" for anything else."""
    return cut(text_of(plain(value), most * 4), most) if isinstance(value, str) else ""


def talk(answer: str, offers: Mapping[str, Collection[str]], pictures: int) -> Heard | str:
    """What it says, or what was wrong with it. `offers`: the values each field takes in this making's own
    recipe; `pictures`: how many she can point at."""
    said = first_object(answer, "reply")
    if not isinstance(said, dict):
        return json_error(answer) or 'the JSON object has no key "reply"'
    reply = line(said.get("reply"), REPLY_MAX)
    if not reply:
        return '"reply" has to be one or two sentences'
    chosen: dict[MakingField, str | None] = {}
    raw = said.get("chosen")
    for name, value in raw.items() if isinstance(raw, dict) else ():
        known = name in offers and (value is None or (isinstance(value, str) and value in offers[name]))
        if known:
            chosen[cast("MakingField", name)] = value
    who = line(said["who"], MAKING_WHO_MAX) if isinstance(said.get("who"), str) else None
    look = line(said.get("look"), MAKING_WHO_MAX) if who else ""
    if who and not look:
        return '"look" is missing: how she looks, in one English sentence'
    begins = said.get("from")
    if type(begins) is not int or not 1 <= begins <= pictures:
        begins = None
    ask = said.get("ask")
    return Heard(
        reply=reply,
        chosen=chosen,
        who=who,
        look=look,
        ask=ask if isinstance(ask, str) and ask in ASKABLE else None,
        draw=said.get("draw") is True,
        begins=begins,
        wish=line(said.get("wish"), MAKING_WORDS_MAX),
    )


def look(answer: str, wish: str) -> Looked | str:
    said = first_object(answer, "who")
    if not isinstance(said, dict):
        return json_error(answer) or 'the JSON object has no key "who"'
    if said.get("who") not in _VERDICTS or said.get("wish") not in _VERDICTS:
        return '"who" and "wish" are each "fine", "known" or "sexual"'
    words = line(said.get("words"), MAKING_WORDS_MAX)
    if wish and said["wish"] == "fine" and not isinstance(said.get("words"), str):
        return '"words" has to be the wish in English'
    return Looked(said["who"], said["wish"], words if wish else "", bool(wish) and said.get("stuff") is True)

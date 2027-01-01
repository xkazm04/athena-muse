"""The daemon's words travel as codes: a field the window shows carries its English and, beside it, a
`Phrase` (`{code, values}`) the window words through its catalog, in English and Arabic alike.

**Where a code sits.** Beside the field it words, named for it with `_code`, in the field's own shape: a
phrase beside a string (`headline`, `headline_code`), a list of phrases beside a list of strings
(`checks`, `checks_code`), a map of phrases beside a map of strings (`why`, `why_code`). A refusal's
`reason` has its `reason_code`. The English stays, for logs, tests and a window that does not know the
code yet; a field written by a model or a person (her replies, a name, a record) has no code.

**Values are plain data**, worded by the window's formatters (`lumen/locale/format.ts`):
- a number; `n` chooses the plural form;
- a sum in US dollars, named `usd` or ending in `_usd`;
- a day as an ISO date (`2026-12-21`);
- a name, a title or other data, as it is;
- a list of names or phrases, joined with commas (`sentences`, one after another);
- another phrase, for a count inside a sentence ("3 facts and 2 sources") or a span ("40 minutes").

**One registry.** Every code the daemon can send is here, with its English: plain words, or `(one,
other)` chosen on `n`. `said` renders the English from it with the window's rules, so the English beside
a code is the English the code means. `uv run python -m athena.codes` writes the registry for the
window's test (`apps/desktop/src/lumen/locale/codes.json`), which holds the catalog to it: every code has
an entry in English (the same words) and in Arabic (the same slots). `tests/test_codes.py` holds the
file to the registry.
"""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path

from athena.codes import (
    alone,
    athenas,
    both,
    cards,
    character,
    common,
    consult,
    data,
    detail,
    develop,
    devices,
    engines,
    files,
    fill,
    front,
    helping,
    keys,
    lab,
    makings,
    many,
    needs,
    openwork,
    own,
    pages,
    partner,
    people,
    portfolio,
    reads,
    refusals,
    renewal,
    report,
    retention,
    routines,
    runs,
    sandbox,
    standing,
    swarms,
    tools,
    trial,
    twins,
    vitals,
)
from athena.contracts import Phrase, PhraseValue

#: One code's English: plain words, or the forms for one and for any other count of `n`.
Entry = str | tuple[str, str]

#: Every code the daemon can send, by area.
AREAS: dict[str, Mapping[str, Entry]] = {
    "common": common.CODES,
    "develop": develop.CODES,
    "cards": cards.CODES,
    "refusals": refusals.CODES,
    "files": files.CODES,  # what of a file could not be read
    "reads": reads.CODES,  # what a project may read, and the card that asks
    "retention": retention.CODES,
    "routines": routines.CODES,
    "engines": engines.CODES,
    "keys": keys.CODES,  # a key that is no key, or that stood among words
    "twins": twins.CODES,
    "report": report.CODES,
    "needs": needs.CODES,
    "character": character.CODES,
    "detail": detail.CODES,  # the layer under a checklist line, and its pictures
    "openwork": openwork.CODES,
    "many": many.CODES,
    "runs": runs.CODES,
    "sandbox": sandbox.CODES,  # whether agents can be contained here
    "swarms": swarms.CODES,
    "helping": helping.CODES,  # work this computer does for a paired one, and the other way round
    "both": both.CODES,  # one project on several computers of one person
    "standing": standing.CODES,
    "lab": lab.CODES,
    "data": data.CODES,  # a data folder this Athena does not open
    "partner": partner.CODES,
    "people": people.CODES,  # sharing is off, and why
    "own": own.CODES,
    "fill": fill.CODES,  # how filling a page went
    "front": front.CODES,  # the page of a project added from a folder
    "pages": pages.CODES,  # how the writing of a page went
    "consult": consult.CODES,
    "tools": tools.CODES,  # who searches the web, and who draws
    "alone": alone.CODES,  # what she did on her own
    "portfolio": portfolio.CODES,  # why a project was not read or a day not written
    "devices": devices.CODES,  # why setting up the devices came to a stop
    "athenas": athenas.CODES,  # those beside the fourteen, and the catalogue
    "makings": makings.CODES,  # one of the person's own, being made
    "renewal": renewal.CODES,  # she brings herself up to date
    "trial": trial.CODES,  # the free trial: how it stands, and our service's refusals
    "vitals": vitals.CODES,  # why nothing new begins on this computer now
}


def _join() -> dict[str, Entry]:
    out: dict[str, Entry] = {}
    for area, codes in AREAS.items():
        for code, entry in codes.items():
            if code in out:
                raise ValueError(f"the code {code} is defined twice ({area})")
            out[code] = entry
    return out


REGISTRY: dict[str, Entry] = _join()

SLOT = re.compile(r"\{(\w+)\}")
DAY = re.compile(r"\d{4}-\d{2}-\d{2}")
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
#: Where the export is written, for the window's test, from the repository's root.
EXPORT = Path("apps/desktop/src/lumen/locale/codes.json")


@dataclass(frozen=True)
class Said:
    """Words the daemon writes: its English, and the phrase the window words."""

    text: str
    code: Phrase


def forms(entry: Entry) -> tuple[str, ...]:
    return (entry,) if isinstance(entry, str) else entry


def slots(entry: Entry) -> set[str]:
    """The names an entry fills, across its forms."""
    return {name for form in forms(entry) for name in SLOT.findall(form)}


def day(when: datetime | date) -> str:
    """A day as a value: its ISO date."""
    return (when.date() if isinstance(when, datetime) else when).isoformat()


def _amount(value: float) -> str:
    rounded = round(value, 1)
    return f"{rounded:,.0f}" if rounded == int(rounded) else f"{rounded:,.1f}"


def _value(name: str, value: PhraseValue) -> str:
    """A value's English, by the rules the window formats it with."""
    if isinstance(value, dict):
        return english(value)
    if isinstance(value, list):
        joint = " " if name == "sentences" else ", "
        return joint.join(_value(name, item) for item in value)
    if isinstance(value, bool):  # never sent: a phrase's values are words and figures
        raise TypeError(f"{name} is a bool")
    if isinstance(value, int | float):
        if name == "usd" or name.endswith("_usd"):
            return "<$0.01" if 0 < value < 0.005 else f"${value:,.2f}"  # a sum that was billed is never $0.00
        return f"{value:,}" if isinstance(value, int) else _amount(value)
    if DAY.fullmatch(value):
        d = date.fromisoformat(value)
        return f"{d.day} {MONTHS[d.month - 1]} {d.year}"
    return value


def english(phrase: Phrase) -> str:
    """The registry's English for a phrase, its values filled. KeyError for a code it does not know or
    a slot without a value."""
    entry = REGISTRY[phrase["code"]]
    values = phrase["values"]
    if isinstance(entry, str):
        form = entry
    else:
        n = values.get("n")
        form = entry[0] if isinstance(n, int | float) and n == 1 else entry[1]
    return SLOT.sub(lambda m: _value(m.group(1), values[m.group(1)]), form)


#: The areas whose sentences are said word for word where they are written, so a caller need not name the
#: code: a refusal (`errors.ApiError`), an engine's readiness, a twin's or a routine's note, why a lab's call
#: ended or one on the trial was refused (the ledger keeps the words alone).
SAID_AS_IS = (refusals, engines, twins, routines, lab, trial)


def _sentences() -> dict[str, str]:
    """The sentences said without values, by their English."""
    return {
        entry: code
        for area in SAID_AS_IS
        for code, entry in area.CODES.items()
        if isinstance(entry, str) and not slots(entry)
    }


#: The sentences said without values, by their English (`sentence`).
SENTENCES: dict[str, str] = _sentences()


def sentence(text: str) -> Phrase | None:
    """The code of words said word for word as one of the registry's sentences, else None."""
    code = SENTENCES.get(text)
    return {"code": code, "values": {}} if code is not None else None


def sentences_of(text: str) -> Phrase | None:
    """The code of a line said as one of the registry's sentences, or as several of them one after another
    (a note that gained a sentence); None when any part of it is not one."""
    whole = sentence(text)
    if whole is not None:
        return whole
    parts = [p for p in re.split(r"(?<=[.!?])\s+", text.strip()) if p]
    found = [sentence(p) for p in parts]
    if len(parts) < 2 or any(f is None for f in found):
        return None
    return {"code": "common.sentences", "values": {"sentences": [f for f in found if f is not None]}}


def closed(doing: str) -> Said | str:
    """A closed project's refusal naming what it refuses: coded when `doing` is one of the registry's."""
    found = SENTENCES.get(doing)
    if found is None or not found.startswith("refusals.doing."):
        return f"This project is closed, so {doing}. A closed project can only be erased."
    return said("refusals.closed", doing={"code": found, "values": {}})


def clipped(said: Said, limit: int) -> Said:
    """A label's English cut to `limit` characters, an ellipsis where it was cut; the phrase stays whole,
    for the window to word and fit."""
    text = " ".join(said.text.split())
    if len(text) > limit:
        head = text[: limit - 1]
        head = head.rsplit(" ", 1)[0] if " " in head else head
        text = head.rstrip(" ,;:.-") + "…"
    return Said(text, said.code)


def phrase(code: str, /, **values: PhraseValue) -> Phrase:
    """A phrase for `code`. ValueError for a code the registry does not hold, or values other than the
    slots it fills: a mistake here would reach the window as words it cannot say."""
    entry = REGISTRY.get(code)
    if entry is None:
        raise ValueError(f"no code {code} in the registry")
    want = slots(entry)
    if set(values) != want:
        raise ValueError(f"{code} fills {sorted(want)}, given {sorted(values)}")
    return {"code": code, "values": dict(values)}


def said(code: str, /, **values: PhraseValue) -> Said:
    """The English and the phrase for `code` with these values."""
    p = phrase(code, **values)
    return Said(english(p), p)


def of(p: Phrase) -> Said:
    """A phrase made elsewhere (a span, a count) as words with their English."""
    return Said(english(p), p)


def texts(items: list[Said]) -> list[str]:
    return [s.text for s in items]


def codes(items: list[Said]) -> list[Phrase]:
    return [s.code for s in items]


def export() -> dict[str, dict[str, object]]:
    """The registry as the window's test reads it: each code's English and the slots it fills."""
    out: dict[str, dict[str, object]] = {}
    for code in sorted(REGISTRY):
        entry = REGISTRY[code]
        en: object = entry if isinstance(entry, str) else {"one": entry[0], "other": entry[1]}
        out[code] = {"en": en, "slots": sorted(slots(entry))}
    return out


def export_text() -> str:
    return json.dumps(export(), ensure_ascii=False, indent=2) + "\n"


#: The window's English for the codes, written from the registry (`said.test.ts` holds it to `EXPORT`).
CATALOG = Path("apps/desktop/src/lumen/locale/en.codes.ts")

_CATALOG_HEAD = """// English words for the daemon's codes (the decision "The daemon's words travel as codes",
// docs/features/arabic.md): each key is "codes." and a code the daemon sends, worded with the same English
// the daemon writes beside it. Written by `uv run python -m athena.codes` from the registry: do not edit.
// Keys start with "codes." so no two files can claim the same one.

import type { Entry } from "./entry";

export const codes = {
"""


def catalog_text() -> str:
    """en.codes.ts: every area's codes in the registry's own order, each with its English."""

    def lit(text: str) -> str:
        return json.dumps(text, ensure_ascii=False)

    out = [_CATALOG_HEAD]
    for area, entries in AREAS.items():
        if not entries:
            continue
        out.append(f"  // {area}\n")
        for code, entry in entries.items():
            key = lit("codes." + code)
            if isinstance(entry, str):
                out.append(f"  {key}: {lit(entry)},\n")
            else:
                out.append(f"  {key}: {{ one: {lit(entry[0])}, other: {lit(entry[1])} }},\n")
    out.append("} as const satisfies Record<string, Entry>;\n")
    return "".join(out)


__all__ = [
    "CATALOG",
    "EXPORT",
    "REGISTRY",
    "Entry",
    "Said",
    "catalog_text",
    "codes",
    "day",
    "english",
    "export",
    "export_text",
    "of",
    "phrase",
    "said",
    "slots",
    "texts",
]

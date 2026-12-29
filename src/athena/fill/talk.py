"""The talk a page is filled from, line by line: who said each line, and which sentence of it a record came
from. Every line has a place ("t3", its second sentence "t3.2"), as a line of a file has."""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any

from athena.contracts import FillSaid

#: How the lines of a talk begin that are the person's (`buildup` writes them); "They said" is the first.
THEIRS = ("They said: ", "In their words: ", "Answer: ")
ASKED = "Athena asked: "
#: An answer that ends so is hers: she proposed it, and nobody said yes.
HERS = ("(they left it to Athena)", "(Athena goes on with this; not confirmed)", "(as Athena remembers it)")
OPEN = "none yet; it stays open"

_SENTENCE = re.compile(r"(?<=[.!?؟。])[\"”»']?\s+(?=\S)")
_WORD = re.compile(r"[^\W_]+")
_DIGITS = {ord(c): str(i % 10) for i, c in enumerate("٠١٢٣٤٥٦٧٨٩")}
#: The names of the months as a sentence says them, whole or cut short: English, German, Czech, French,
#: Spanish, Italian, Dutch and Arabic. "3 marathons" is no day of March.
_MONTHS = (
    r"jan(?:\.|u?ar[iy]?|uary|vier)?|jän(?:ner)?|led(?:en|na|nu)|enero|gennaio|يناير|كانون الثاني",
    r"feb(?:\.|ruary|ruar[iy]?|brero|braio)?|février|únor[au]?|فبراير|شباط",
    r"mar(?:\.|ch|s|zo)|märz|maart|březn?a?|březen|آذار|مارس",
    r"apr(?:\.|il[el]?)?|avril|abril|dub(?:en|na|nu)|[أا]بريل|نيسان",
    r"may|mai|mayo|mei|maggio|květ(?:en|na|nu)|مايو|أيار",
    r"june?|juni|juin|junio|giugno|červ(?:en|na|nu)|يونيو|حزيران",
    r"july?|juli|juillet|julio|luglio|červen(?:ec|ce|ci)|يوليو|تموز",
    r"aug(?:\.|ust|ustus)?|août|agosto|srp(?:en|na|nu)|أغسطس|آب",
    r"sept?(?:\.|ember|tembre|iembre)?|settembre|září|سبتمبر|أيلول",
    r"o[ck]t(?:\.|ober|obre|ubre)?|ottobre|říj(?:en|na|nu)|أكتوبر|تشرين الأول",
    r"nov(?:\.|ember|embre|iembre)?|listopadu?|نوفمبر|تشرين الثاني",
    r"de[cz](?:\.|ember|embre)?|décembre|dic(?:iembre|embre)|prosin(?:ec|ce|ci)|ديسمبر|كانون الأول",
)
_ANY = "|".join(f"(?P<m{i}>{names})" for i, names in enumerate(_MONTHS, 1))
_DAY_MONTH = re.compile(
    rf"(?<![\d.,:])(?P<day>\d{{1,2}})(?:st|nd|rd|th|er|\.)?\s+(?:of\s+|de\s+)?(?:{_ANY})(?!\w)", re.I
)
_MONTH_DAY = re.compile(rf"(?<!\w)(?:{_ANY})\s+(?P<day>\d{{1,2}})(?:st|nd|rd|th)?(?![\d.,:]*\d)", re.I)
_ISO_DAY = re.compile(r"(?<!\d)\d{4}-(\d\d)-(\d\d)(?!\d)")
_DOTTED = re.compile(r"(?<![\d.])(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(?:\d{4}|\d\d)(?!\d)|(?!\d))")
#: Fewer letters than this name nothing.
NAME_MIN = 3


@dataclass(frozen=True)
class Line:
    at: str
    text: str  # as it stands in the talk
    words: str  # without what only says whose it is
    theirs: bool
    asked: str = ""  # what she had asked when they said it

    def sentences(self) -> list[str]:
        return [s for s in _SENTENCE.split(self.words) if s.strip()]


def lines(talk: str) -> list[Line]:
    """Every line that says something. In a talk that names who speaks, only what is marked as theirs is; what
    follows an empty line is nobody's until it is marked, so a line she wrote is never taken for theirs. A
    text without such marks is all theirs."""
    raw = talk.splitlines()
    marked = any(x.startswith((ASKED, THEIRS[0])) for x in raw)
    out: list[Line] = []
    theirs, asked = not marked, ""
    for text in raw:
        said = text.strip()
        if not said:
            theirs = not marked
            continue
        words = said
        if marked:
            mark = next((m for m in THEIRS if text.startswith(m)), None)
            if mark is not None:
                words = said[len(mark) :].strip()
                theirs = not words.endswith(HERS) and words != OPEN
            elif text.startswith(ASKED):
                theirs, words = False, said[len(ASKED) :].strip()
                asked = words
            elif re.match(r"(?:Athena|What Athena|Facts they told|What always waits)\b", said):
                theirs = False
        if len(words) > 1 and words[0] == '"' and words[-1] == '"':
            words = words[1:-1]
        first = marked and text.startswith(THEIRS[0])
        out.append(Line(f"t{len(out) + 1}", said, words.strip('"'), theirs, "" if first else asked))
    return out


def numbered(them: Iterable[Line]) -> str:
    """The talk as a call is given it, each line after its place."""
    return "\n".join(f"[{x.at}] {x.text}" for x in them)


def tokens(text: str) -> set[str]:
    """The words of a text as two texts are compared: small letters, no article written together with it."""
    found = {w.casefold() for w in _WORD.findall(text)}
    return {w[2:] if w.startswith("ال") and len(w) > 4 else w for w in found}


def days(text: str) -> dict[tuple[int, int], str]:
    """Every day the text names by its number and its month, as (month, day), with the words it stands in."""
    out: dict[tuple[int, int], str] = {}
    text = text.translate(_DIGITS)
    for m in _ISO_DAY.finditer(text):
        out.setdefault((int(m[1]), int(m[2])), m[0])
    for m in _DOTTED.finditer(text):
        out.setdefault((int(m[2]), int(m[1])), m[0])
    for found in (_DAY_MONTH, _MONTH_DAY):
        for m in found.finditer(text):
            if found is _MONTH_DAY and m[0].startswith("may"):
                continue  # "I may 3 times"
            month = next(i for i in range(1, 13) if m[f"m{i}"])
            out.setdefault((month, int(m["day"])), m[0])
    return {(month, day): said for (month, day), said in out.items() if month <= 12 and 1 <= day <= 31}


def names(name: str, text: str) -> bool:
    """Whether the text speaks of what is called `name`: a word of it stands there, its ending aside, or its
    number does."""
    there = tokens(text)
    for w in tokens(name):
        if w.isdigit():
            if w in there:
                return True
        elif len(w) >= NAME_MIN and any(x[: max(4, len(w) - 2)] == w[: max(4, len(w) - 2)] for x in there):
            return True
    return False


def place(line: Line, *held: Any) -> str:
    """Which sentence of the line what is held came from; the whole line when none stands out."""
    parts = line.sentences()
    if len(parts) < 2:
        return line.at
    wanted = tokens(" ".join(str(h) for h in held))
    for h in held:  # a day is told by its number, and not by its year
        if found := re.fullmatch(r"\d{4}-\d\d-(\d\d)", str(h)):
            wanted |= {str(int(found.group(1)))}
    score = [sum(1 for w in tokens(p) if w in wanted and (w.isdigit() or len(w) >= NAME_MIN)) for p in parts]
    best = max(score)
    return f"{line.at}.{score.index(best) + 1}" if best else line.at


def said(them: Iterable[Line], places: Iterable[str]) -> list[FillSaid]:
    """The person's own words behind these places, each once."""
    by = {x.at: x for x in them if x.theirs}
    out: list[FillSaid] = []
    for at in dict.fromkeys(places):
        head, _, n = at.partition(".")
        line = by.get(head)
        if line is None:
            continue
        parts = line.sentences()
        words = parts[int(n) - 1] if n.isdigit() and 0 < int(n) <= len(parts) else line.words
        one: FillSaid = {"at": at, "words": words}
        if line.asked:
            one["asked"] = line.asked
        out.append(one)
    return out


def of(kept: Mapping[str, Any]) -> str:
    """The talk of a build-up as it was kept: the sentence, what was asked, and what they said to it. What she
    settled herself is marked as hers."""
    questions = {q["id"]: q for q in (kept.get("plan") or {}).get("questions", [])}
    out = [f'They said: "{_one(kept["sentence"])}"', ""]
    marks = {"athena": HERS[0], "assumed": HERS[1], "memory": HERS[2]}
    for a in kept.get("answers", []):
        q = questions.get(a["question"])
        if q is None:
            continue
        chosen = ", ".join(o["label"] for o in q.get("options", []) if o["value"] in a["values"])
        out.append(f"{ASKED}{q['ask']}")
        if chosen:
            out.append(f"Answer: {chosen} {marks.get(a['source'], '')}".rstrip())
        if a.get("note"):
            out.append(f'In their words: "{_one(a["note"])}"')
        out.append("")
    return "\n".join(out).strip()


def _one(text: str) -> str:
    """On one line: what stood after an empty one would be nobody's."""
    return " ".join(text.split())

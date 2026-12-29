"""Whether a line of hers stands on what the person said. Checked by code before anything is written: a model
may choose what is worth keeping, and never what was said."""

from __future__ import annotations

import re
import unicodedata

from athena import recall_terms
from athena.memory_unread import held_in, words_of

#: Of the words of a fact, at most this share may be other ones than the person used.
OTHER_WORDS = 0.34
#: From this share on, both ways, two facts are the same one said twice.
SAME = 0.9
#: To be joined by her two facts must share this much of the shorter one, and every number and name.
ALIKE = 0.5

#: What may open a sentence before its first word.
_OPENS = " \"'\u201c\u201d\u2018\u2019«»(-"
_NUMBER = re.compile(r"\d+(?:[.,:/\-\u00a0\u202f ]\d+)*")
_WORD = re.compile(r"\w+")
#: What is written as one piece: an address, a link, a file's name.
_PIECE = re.compile(r"\S*(?:@|://|\w\.\w)\S*")


_COUNTED = """
two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen
eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million dozen half
monday tuesday wednesday thursday friday saturday sunday january february march april june july august
september october november december
اثنان اثنين اثنتان اثنتين ثلاثة ثلاث أربعة أربع خمسة خمس ستة ست سبعة سبع ثمانية ثماني تسعة تسع عشرة عشر
عشرين ثلاثين أربعين خمسين ستين سبعين ثمانين تسعين مئة مائة ألف نصف ربع
الأحد الاثنين الثلاثاء الأربعاء الخميس الجمعة السبت
يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر
"""


def _plain(text: str) -> str:
    """The text with every digit written 0 to 9."""
    return "".join(str(unicodedata.digit(c)) if c.isdigit() and c.isdecimal() else c for c in text)


def numbers(text: str) -> set[str]:
    """Each number of a text by its digits alone, and each run of digits in it."""
    out: set[str] = set()
    for found in _NUMBER.findall(_plain(text)):
        runs = re.findall(r"\d+", found)
        out |= {"".join(runs), *runs}
    return out


def _numbers_missing(text: str, source: str) -> bool:
    there = numbers(source)
    for found in _NUMBER.findall(_plain(text)):
        runs = re.findall(r"\d+", found)
        if "".join(runs) not in there and not all(run in there for run in runs):
            return True
    return False


def _days(text: str) -> set[str]:
    """The numbers written as words, the weekdays and the months in a text."""
    return {w for w in map(_core, _WORD.findall(text)) if w in _AS_WORDS}


def _core(word: str) -> str:
    """An Arabic word without its article, any other without a plural's s, and both without marks."""
    word = recall_terms.bare(word)
    return word.removeprefix("ال") if recall_terms.is_arabic(word) else word.removesuffix("s")


def _names(text: str) -> tuple[set[str], set[str]]:
    """The words written with a capital, and those of them that begin a sentence, which may be a name or not.
    A script without capitals has none, and there the share of other words decides alone."""
    out: set[str] = set()
    first: set[str] = set()
    common = recall_terms.common(text)
    for found in _WORD.finditer(text):
        before = text[: found.start()].rstrip(_OPENS)
        begins = not before or before[-1] in ".!?:\n"
        word = found.group()
        if word[0].isupper() and recall_terms.bare(word) not in common:
            (first if begins else out).add(recall_terms.bare(word))
    return out, first


def _spoken(source: str) -> set[str]:
    return {recall_terms.bare(w) for w in _WORD.findall(source)}


def _name_missing(fact: str, source: str) -> bool:
    """A name of the fact stands nowhere in the source. A word that begins a sentence may stand there in
    another form of it: "Allergic" where they said "allergies"."""
    names, first = _names(fact)
    return bool(names - _spoken(source)) or any(
        held_in(words_of(w), source) < 1 for w in first if words_of(w)
    )


def why_not(fact: str, source: str, old: str = "") -> str | None:
    """Why this fact does not stand on these words of the person's, for the log; None when it does. Of the
    fact it takes the place of, `old`, it may have the words and the names, and no number or day: those are
    what changed."""
    if _numbers_missing(fact, source):
        return "a number"
    if _days(fact) - _days(source):
        return "a day"
    source = f"{source}\n{old}"
    if _name_missing(fact, source):
        return "a name"
    said = source.casefold()
    if any(piece.casefold().strip(".,;:!?()") not in said for piece in _PIECE.findall(fact)):
        return "an address"
    words = [w for w in words_of(fact) if not w.word.isdigit()]  # its numbers were looked at
    if not words or 1 - held_in(words, source) > OTHER_WORDS:
        return "other words"
    return None


def same(a: str, b: str) -> bool:
    """The same fact said twice."""
    return numbers(a) == numbers(b) and held_in(words_of(a), b) >= SAME and held_in(words_of(b), a) >= SAME


#: Numbers and days written as words: a fact has none that was not said. "One" and "may" are said of
#: anything.
_AS_WORDS = frozenset(map(_core, _COUNTED.split()))


def stands_whole(fact: str, source: str) -> bool:
    """All of the fact is in these words."""
    words = words_of(fact)
    return bool(words) and held_in(words, source) >= SAME and not _numbers_missing(fact, source)


def about_it(fact: str, source: str, share: float = 0.0) -> bool:
    """Whether these words speak of what the fact says: one of its words at least, or this share of them."""
    held = held_in(words_of(fact), source)
    return held > 0 and held >= share


def leaves_open(old: str, new: str) -> bool:
    """Whether the old fact says something, beside its numbers and days, that the new one does not."""
    words = [w for w in words_of(old) if not w.word.isdigit() and _core(w.word) not in _AS_WORDS]
    return bool(words) and held_in(words, new) < 1


def joinable(a: str, b: str) -> bool:
    """Whether one of two facts may stand for both, with no number and no name lost."""
    if numbers(a) != numbers(b) or _name_missing(a, b) or _name_missing(b, a):
        return False
    one, two = words_of(a), words_of(b)
    return held_in(one, b) >= ALIKE if len(one) <= len(two) else held_in(two, a) >= ALIKE

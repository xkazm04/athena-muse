"""The words a question searches memory with. No model and no stemmer: common words are left out, so
they use up none of the question's places; an inflected word also searches the start it shares with
its other forms; an Arabic word searches with and without its article, joined particles, attached
pronoun and hamza. The full-text index already reads Latin letters with and without their marks
(FTS5 unicode61), not Arabic vowel marks or hamza."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

#: How many words of one question are searched.
TERMS_MAX = 12
#: Arabic vowel marks, the Quranic marks, the superscript alef and the tatweel stretch.
MARKS = "\u0610-\u061a\u064b-\u065f\u0670\u0640"
_MARK = re.compile(f"[{MARKS}]")
_ARABIC = re.compile("[\u0621-\u064a]")
#: The article, alone or after a joined particle; then the particles that join a word on their own.
_ARTICLE = ("وال", "بال", "فال", "كال", "لل", "ال")
_PARTICLE = ("و", "ف", "ب", "ل", "ك")
#: Attached pronouns and the feminine ending, longest first.
_SUFFIX = ("تنا", "تها", "تهم", "تي", "تك", "ته", "ها", "هم", "هن", "كم", "نا", "ني", "ي", "ك", "ه", "ة")  # noqa: RUF001
_ALEF = "اأإآ"
_VOWEL_END = "aeiouyáéíóúůýě"


def plain(text: str) -> str:
    """A text without any mark, its capitals kept."""
    spread = unicodedata.normalize("NFKD", text)
    return "".join(c for c in spread if not unicodedata.combining(c) and c != "\u0640")


def bare(word: str) -> str:
    """A word lower-cased and without any mark: how two spellings are compared."""
    return plain(word.casefold())


#: Words that say nothing of what is asked, each language's own. A question made only of these searches
#: nothing. A word of one is a word like any other in a text of another (`_names`).
_ENGLISH = """
a about again also am an and any anything are as at be been but by can could did do does doing done
for from had has have how i if in is it its just know me much my need no not of on one or our please
say said so take tell than that the their them then there these they thing think this those thought
to too us very was we were what when where which who whom why with would you your
"""
_CZECH = """
aby ale ani asi až bez bude budu by byl byla bylo být co čeho čem čemu čím další dnes do ho i já jak
jaká jaké jaký je jeho jejich jen ještě ji jim jsem jsi jsme jsou jste k kam kde kdo kdy když ke
která které který ku má mám máme máš mě mé mi mnou mně moc moje moji můj můžeš můžu na nad nám naše
naši náš ne nebo něco nějaký není než nic o od po pod pokud pro proč prosím před přes
při s se si svou svůj svých ta tak taky také te tě ten tento ti tím to tobě tom tomu toto tu tuto ty
tyhle už v vám váš ve více však víš z za ze že
"""
_ARAB = """
أن أو أي أين إذا إلى إن التي الذي ان ثم ذلك عن على عند عندي عنده في قد كل كم كيف لا لقد لك لكن لم لن
لي ما ماذا متى مع من منذ هذا هذه هل هو هي هناك و يا يمكن يمكنك تلك لماذا أنا أنت نحن هم قلت
"""
_LISTS = tuple(frozenset(bare(w) for w in text.split()) for text in (_ENGLISH, _CZECH, _ARAB))
STOP = frozenset().union(*_LISTS)

#: Common words that are a first name too, or a word that says something in another of the languages. They
#: tell nothing of the language of a text, and alone they are not common.
_DOUBLE = frozenset(["ani", "jen", "ji", "jim", "kam", "ten", "tim", "tom", "ty"])
#: Those that hardly ever begin a Czech sentence as a common word. With its marks ("Tím") one is no name.
_NAME_FIRST = frozenset(["jim", "tim", "tom"])
#: Written with a capital out of politeness.
_POLITE = frozenset(["te", "ti", "tobe", "ty", "vam", "vas"])
#: What stands between the end of a sentence and the first word of the next.
_OPENS = " \"'\u201c\u201d\u201e\u2018\u2019\u201a«»(-*\u2013\u2014"


@dataclass(frozen=True)
class Term:
    """One word of a question, as it is searched: the word itself, and the starts it is found by."""

    word: str
    starts: tuple[str, ...]


def _starts(word: str) -> tuple[str, ...]:
    """The start an inflected word shares with its other forms: one or two letters cut."""
    n = len(word)
    if n < 4 or not word.isalpha():
        return ()
    if n == 4:
        return (word[:-1] if word[-1] == "s" or word[-1] in _VOWEL_END else word,)
    return (word[:-1] if n < 7 else word[:-2],)


def _arabic(word: str) -> tuple[str, ...]:
    """The word without article, particle and pronoun, then every way those join it in writing."""
    core = next((word[len(a) :] for a in _ARTICLE if word.startswith(a) and len(word) - len(a) >= 2), "")
    if not core:
        joined = word[:1] in _PARTICLE and len(word) >= 5
        core = word[1:] if joined else word
    short = next((core[: -len(s)] for s in _SUFFIX if core.endswith(s) and len(core) - len(s) >= 3), core)
    spelled = [short]
    if short[0] in _ALEF:
        spelled = [a + short[1:] for a in _ALEF]
    return tuple(j + s for s in spelled for j in ("", "و", "ب", "ل", *_ARTICLE))


def _begins(text: str, at: int) -> bool:
    """Whether a sentence, a line or a quotation begins with the word at `at`."""
    before = text[:at].rstrip(_OPENS)
    return not before or before[-1] in ".!?:\n\u2026" or any(c in _OPENS[1:9] for c in text[len(before) : at])


def _names(text: str) -> set[str]:
    """The common words that are none in this text. Most are a word of another language than the text's:
    "Tom", "Tim", "Jim" and "Jen" say nothing in Czech and are people in English. In the text's own language
    it is the capital in the middle of a sentence that tells."""
    words = [(m.group(), bare(m.group()), m.start()) for m in re.finditer(r"\w+", text)]
    if STOP.isdisjoint(w for _, w, _ in words):
        return set()
    # a piece after an apostrophe ("Tom's", "I've") is no word of its own
    whole = [w for w in words if text[max(0, w[2] - 1) : w[2]] not in ("'", "\u2019")]
    tells = {w for _, w, _ in whole if len(w) > 1 and w not in _DOUBLE}
    spoken = [len({w for w in tells & one if sum(w in x for x in _LISTS) == 1}) for one in _LISTS]
    most = max(spoken)
    here = [one for one, n in zip(_LISTS, spoken, strict=True) if n == most and n]
    inside = [w for w, _, at in whole if not _begins(text, at)]
    heading = len(inside) > 2 and 2 * sum(w[0].isupper() for w in inside) > len(inside)
    out: set[str] = set()
    for word, key, at in whole:
        if key not in STOP or len(key) < 2:
            continue
        if word[0] == "\u0622":  # Anne, and none of the common words is written with it
            out.add(key)
        elif not any(key in one for one in here):
            if here or (key in _DOUBLE and word.casefold() == key):
                out.add(key)
        elif word[0].isupper() and word[1:].islower() and not heading:
            if _begins(text, at):
                named = key in _NAME_FIRST and word.casefold() == key
            else:
                named = not (key in _POLITE and _LISTS[1] in here)
            if named:
                out.add(key)
    return out


def common(text: str) -> frozenset[str]:
    """The words that say nothing in this text."""
    return STOP - _names(text)


def terms(query: str, most: int = TERMS_MAX) -> list[Term]:
    """The words of `query` worth searching, in order, `most` at most."""
    out: list[Term] = []
    query = _MARK.sub("", query)
    seen = set(common(query))
    for word in re.findall(r"\w+", query):
        word = word.casefold()
        key = bare(word)
        if key in seen or (len(key) < 2 and not key.isdigit()):
            continue
        seen.add(key)
        out.append(Term(word, _arabic(word) if _ARABIC.search(word) else _starts(word)))
    return out[:most]


def is_arabic(word: str) -> bool:
    return bool(_ARABIC.search(word))


def match(found: list[Term]) -> str:
    """The full-text query: a word found whole counts beside its start, so a name beats a common one."""
    parts = dict.fromkeys(p for t in found for p in (f'"{t.word}"', *(f'"{s}"*' for s in t.starts)))
    return " OR ".join(parts)


def match_all(found: list[Term]) -> str:
    """The full-text query that finds a text only when it holds every one of the words, the last of which may
    still be being typed: each counts as the beginning of a longer one, however short."""
    return " AND ".join(f'({match([t])} OR "{t.word}"*)' for t in found)


def likes(found: list[Term]) -> list[str]:
    """The same search as LIKE patterns, for a SQLite without the full-text index. A start is inside
    its own word, so it is enough."""
    return list(dict.fromkeys(f"%{s}%" for t in found for s in (t.starts or (t.word,))))


def score(text: str, found: list[Term]) -> int:
    """How many of the words a text holds once its vowel marks are gone: for the rows the index cannot
    read, since it takes a mark for the end of a word."""
    words = re.findall(r"\w+", _MARK.sub("", text.casefold()))
    return sum(any(w == t.word or any(w.startswith(s) for s in t.starts) for w in words) for t in found)

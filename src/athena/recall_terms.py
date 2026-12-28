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


def bare(word: str) -> str:
    """A word lower-cased and without any mark: how two spellings are compared."""
    spread = unicodedata.normalize("NFKD", word.casefold())
    return "".join(c for c in spread if not unicodedata.combining(c) and c != "\u0640")


#: Words that say nothing of what is asked, in English, Czech and Arabic. A question made only of
#: these searches nothing.
_COMMON = """
a about again also am an and any anything are as at be been but by can could did do does doing done
for from had has have how i if in is it its just know me much my need no not of on one or our please
say said so tell than that the their them then there these they thing think this those thought
to too us very was we were what when where which who whom why with would you your

aby ale ani asi až bez bude budu by byl byla bylo být co čeho čem čemu čím další dnes do ho i já jak
jaká jaké jaký je jeho jejich jen ještě ji jim jsem jsi jsme jsou jste k kam kde kdo kdy když ke
která které který ku má mám máme máš mě mé mi mnou mně moc moje moji můj můžeš můžu na nad nám naše
naši náš ne nebo něco nějaký není než nic o od po pod pokud pro proč prosím před přes
při s se si svou svůj svých ta tak taky také te tě ten tento ti tím to tobě tom tomu toto tu tuto ty
tyhle už v vám váš ve více však víš z za ze že

أن أو أي أين إذا إلى إن التي الذي ان ثم ذلك عن على عند عندي عنده في قد كل كم كيف لا لقد لك لكن لم لن
لي ما ماذا متى مع من منذ هذا هذه هل هو هي هناك و يا يمكن يمكنك تلك لماذا أنا أنت نحن هم قلت
"""
STOP = frozenset(bare(w) for w in _COMMON.split())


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


def terms(query: str) -> list[Term]:
    """The words of `query` worth searching, in order, TERMS_MAX at most."""
    out: list[Term] = []
    seen: set[str] = set()
    for word in re.findall(r"\w+", _MARK.sub("", query.casefold())):
        key = bare(word)
        if key in seen or key in STOP or (len(key) < 2 and not key.isdigit()):
            continue
        seen.add(key)
        out.append(Term(word, _arabic(word) if _ARABIC.search(word) else _starts(word)))
    return out[:TERMS_MAX]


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

"""A model's words as they are shown: plain text (ADR 0101). Pure.

Nothing in Think lab draws a mark, so the calls ask for none (`prompts.VOICE`) and what comes all the same is
taken off here, before anything of an answer is read: marks that surround words, a heading's `#`, and what
begins the lines of a list. An address stays as it is, and so does a word that holds such a mark itself, like
`snake_case` or 2*3."""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

#: What a sum is worked out by: there a star is no mark.
_RULES = ("rule", "most", "least")
#: A longer text is left as it is: nothing in a lab holds one, and it is refused for its length.
LONG = 4_000

_ADDRESS = re.compile(r"(?:https?://|www\.)[^\s`]*[^\s`*_.,;:!?)\]}'\"»”\u2019]", re.I)
_KEPT = re.compile("\ue000(\\d+)\ue001")
#: Each kind of mark around words. Bold may stand inside a run of letters, as where words have no spaces; the
#: others only where a word begins and ends.
_AROUND = (
    re.compile(r"(`+)(?!`)(.+?)(?<!`)\1(?!`)"),
    re.compile(r"(?<![A-Za-z0-9*])(\*\*)(?!\s)(.+?)(?<!\s)\1(?![A-Za-z0-9*])"),
    re.compile(r"(?<![\w*/\\=])(\*)(?![\s*])(.+?)(?<!\s)\1(?![\w*/\\=])"),
    re.compile(r"(?<![\w/\\=&?#@.-])(_{1,3})(?![\s_])(.+?)(?<!\s)\1(?![\w/\\=&@-])"),
)
#: What begins a line. "# of players" is no heading, "- 5 degrees" no list, and "24. December" no number of
#: one: a number with a dot goes only where the lines are counted from 1.
_BEGINS = re.compile(r"(?:#{1,6}\s+(?=[^\sa-z])|[-*•]\s+(?=[^\s\d]))?(?:\d{1,2}\)\s+(?=\S))?")
_NUMBER = re.compile(r"(\d{1,2})\.\s+(?=\S)")
_ENDED = re.compile("[.!?:;,\u2026\u3002\uff1f\uff01\u061f\u061b\u060c][\"'”\u2019»)]*$")
#: What is short for a word and stands before a name: "Dr. Hallam" is one sentence with what follows.
_SHORT = "".join(
    rf"(?<!\b{w})"
    for w in ("Dr", "MUDr", "Mr", "Mrs", "Ms", "Prof", "Ing", "Mgr", "St", "Nr", "vs", r"e\.g", r"i\.e")
)
#: Where a whole sentence ends: not after a number ("on 24. December") or before a small letter ("e.g. a").
_SENTENCE = re.compile(
    f"(?:(?<![\\d.]){_SHORT}\\.|[!?\u2026])+[\"'”\u2019»)]*(?=\\s+[^\\sa-z]|\\s*$)|[\u3002\uff1f\uff01\u061f]"
)


def plain(text: str) -> str:
    """The text without its marks, on one line."""
    if len(text) > LONG:
        return text
    kept: list[str] = []

    def away(m: re.Match[str]) -> str:
        kept.append(m[0])
        return f"\ue000{len(kept) - 1}\ue001"

    text = _ADDRESS.sub(away, text.replace("\ue000", ""))
    text = _lines(text)
    for _ in range(3):  # one kind may stand inside another
        was = text
        for marks in _AROUND:
            text = marks.sub(_bared, text)
        if text == was:
            break
    return _KEPT.sub(lambda m: kept[int(m[1])], text)


def _bared(m: re.Match[str]) -> str:
    """What the marks surround, when that is words: a row of stars is none."""
    return m[2] if re.search(r"[\w\ue001]", m[2]) else m[0]


def _lines(text: str) -> str:
    """The lines as one, without what begins a heading or a line of a list; each such line ends as a sentence
    does, or the next one would run into it."""
    lines = [line for raw in text.splitlines() if (line := " ".join(raw.split()))]
    numbers = [int(m[1]) for line in lines if (m := _NUMBER.match(line))]
    counted = len(numbers) > 1 and numbers == list(range(1, len(numbers) + 1))
    out: list[str] = []
    for n, line in enumerate(lines, 1):
        begins = (_NUMBER.match(line) if counted else None) or _BEGINS.match(line)
        bare = line[begins.end() :] if begins else line
        apart = bare != line or (line[0] in "*_" and line[-1] in "*_")  # a line all in bold is a heading
        if apart and n < len(lines) and not _ENDED.search(bare.rstrip("*_`")):
            bare += "."
        out.append(bare)
    return " ".join(out)


def plain_all(value: Any, clean: Callable[[str], str] = plain) -> Any:
    """Every text of an answer, however deep; what is no text is left as it is."""
    if isinstance(value, str):
        return clean(value)
    if isinstance(value, list):
        return [plain_all(v, clean) for v in value]
    if isinstance(value, dict):
        return {k: v if k in _RULES else plain_all(v, clean) for k, v in value.items()}
    return value


def cut(text: str, most: int) -> str:
    """The text when it is no longer than `most`, else its whole sentences that fit, else its whole words."""
    if len(text) <= most:
        return text
    ends = [m.end() for m in _SENTENCE.finditer(text) if m.end() <= most]
    return text[: ends[-1]] if ends else shortened(text, most)


def sentences(text: str) -> int:
    """How many sentences it has; one that is not ended counts."""
    ends = [m.end() for m in _SENTENCE.finditer(text)]
    return len(ends) + bool(text[ends[-1] if ends else 0 :].strip())


def shortened(text: str, most: int) -> str:
    """The text when it is no longer than `most`, else the first of its words, never cut inside one."""
    if len(text) <= most:
        return text
    head = text[: most - 1]
    if text[most - 1] != " " and " " in head:
        head = head.rsplit(" ", 1)[0]
    return head.rstrip(" ,;:-") + "…"

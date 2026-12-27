"""The words a learned voice line shows in (ADR 0111): the person's own, exactly as they stand in the
message they wrote.

The model copies the words, this code finds them. Words count only when they stand in the part of that
message she was given, so a page shows a habit in the person's own words and never in a model's. Two
things are forgiven, because programs change them in passing: a run of spaces and line breaks counts as
one, and every apostrophe and quotation mark as the same. What is kept is the message's own writing,
never the model's copy. Words that do not stand there, are too long or one too many are left out without
a word, and the line stays.

That proves whose words they are, not that they show the habit. The habit is the model's reading, which
is why a line and its words are shown together, for the person to judge. They are the person's words:
nothing here logs them.
"""

from __future__ import annotations

import re
from typing import Any

from athena.contracts import PieceShown

WORDS_MAX = 120  # characters of one piece of a message
PER_SAMPLE = 2  # pieces of one message on one line
PER_LINE = 12

#: Apostrophes and quotation marks, straight and curly, single and double: a model that writes JSON, and
#: many an editor, turn one into another.
_MARKS = (
    "'\"`\u00b4\u02bc\u2018\u2019\u201a\u201b\u201c\u201d\u201e\u201f\u2032\u2033\u2039\u203a\u00ab\u00bb"
)
_ANY_MARK = f"[{re.escape(_MARKS)}]"


def standing(words: Any, text: str) -> str:
    """`words` as they stand in `text`, spaces, line breaks and marks as `text` writes them; "" when they
    do not stand there or take more than WORDS_MAX characters of it."""
    parts = words.split() if isinstance(words, str) else []
    if not parts or len(" ".join(parts)) > WORDS_MAX:
        return ""
    pattern = r"\s+".join("".join(_ANY_MARK if c in _MARKS else re.escape(c) for c in p) for p in parts)
    found = (m.group() for m in re.finditer(pattern, text))
    return next((f for f in found if len(f) <= WORDS_MAX), "")


def checked(raw: Any, given: dict[str, str]) -> list[PieceShown]:
    """The words of one line that stand in the messages she was given (`given`: sample id -> what she
    read of it), in the order the model named them, each once."""
    out: list[PieceShown] = []
    for item in raw if isinstance(raw, list) else []:
        if not isinstance(item, dict):
            continue
        sample = item.get("sample")
        if not isinstance(sample, str) or sample not in given:
            continue
        words = standing(item.get("words"), given[sample])
        piece: PieceShown = {"sample": sample, "words": words}
        if not words or piece in out or sum(p["sample"] == sample for p in out) >= PER_SAMPLE:
            continue
        out.append(piece)
    return out[:PER_LINE]

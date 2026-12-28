"""Small changes to a page, as she writes them: a mend and a wish go in by the same two functions."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import NamedTuple


class Edit(NamedTuple):
    old: str
    new: str
    #: Which block of the page it is for: "html", or "json" for her words.
    where: str = "html"


@dataclass(frozen=True)
class Applied:
    html: str
    #: Why nothing was changed, a line for each edit that does not fit; empty when all of them are in.
    bad: list[str]
    #: Her words, as text; "" where none were given.
    words: str = field(default="")


_EDIT = re.compile(
    r"^<{7}[ \t]*(\w*)[^\n]*\n(.*?)\n?^={7}[ \t]*\n(.*?)\n?^>{7}[^\n]*$", re.DOTALL | re.MULTILINE
)
_OPENS = re.compile(r"^<{7}", re.MULTILINE)


def parsed(answer: str) -> list[Edit]:
    """The changes in her answer, each an old and a new text between the marks MENDING.md has. One that was
    begun and not ended has no old text, so that it fits nowhere and none of them goes in."""
    text = answer.replace("\r\n", "\n")
    found = [Edit(m[2], m[3], "json" if m[1].lower() == "json" else "html") for m in _EDIT.finditer(text)]
    cut = len(_OPENS.findall(text)) - len(found)
    return found + [Edit("", "")] * max(0, cut)


def applied(html: str, edits: list[Edit], words: str = "") -> Applied:
    """All of them or none: each old text stands in its block exactly once, as the ones before it left it."""
    now, bad = {"html": html, "json": words}, []
    for one in edits:
        often = now[one.where].count(one.old) if one.old else 0
        if often == 1:
            now[one.where] = now[one.where].replace(one.old, one.new)
        else:
            what = "is not there" if one.old else "is empty, or the change was not ended"
            bad.append(f"{one.where}: the old text {'stands there more than once' if often else what}")
            bad[-1] += f": {one.old[:120]}" if one.old else ""
    return Applied(html, bad, words) if bad else Applied(now["html"], [], now["json"])

"""Days that can be read in two ways (ADR 0139).

From the readers of paper that left with the chores (`git show 1f0c1648:src/athena/senses/normalise.py`). They
read 05/06/2026 as Americans write it; here such a day stays as printed and the person is asked.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Literal, NamedTuple

Order = Literal["ask", "day_first", "month_first"]

_SLASHED = re.compile(r"(?<![\w/])(\d{1,2})/(\d{1,2})/(?:\d{4}|\d{2})(?![\w/])")


class Days(NamedTuple):
    """How a file writes its days with slashes: `order` as its own days show it, or `ask`, and the first one
    that can be read in two ways."""

    order: Order
    shown: str


class DaysSeen:
    """Looks through a file's lines for days written with slashes. One day after the twelfth says how the
    whole file writes them; two that disagree say nothing."""

    def __init__(self) -> None:
        self._day_first = self._month_first = False
        self._shown = ""

    def look(self, text: str) -> None:
        if "/" not in text:
            return
        for found in _SLASHED.finditer(text):
            a, b = int(found.group(1)), int(found.group(2))
            if 12 < a <= 31 and 1 <= b <= 12:
                self._day_first = True
            elif 12 < b <= 31 and 1 <= a <= 12:
                self._month_first = True
            elif not self._shown and a != b and 1 <= a <= 12 and 1 <= b <= 12:
                self._shown = found.group(0)

    def found(self) -> Days | None:
        """None when no day in the file can be read in two ways."""
        if not self._shown:
            return None
        if self._day_first != self._month_first:
            return Days("day_first" if self._day_first else "month_first", self._shown)
        return Days("ask", self._shown)


def days_in(lines: Iterable[str]) -> Days | None:
    seen = DaysSeen()
    for line in lines:
        seen.look(line)
    return seen.found()

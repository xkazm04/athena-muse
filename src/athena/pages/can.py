"""What a page can do today, told in the same words to the interview (W1.6), to the writer of a page (W1.3)
and to the box under it (W1.9), so that none of them promises more. What changes it changes `CAN.md` in the
same commit."""

from __future__ import annotations

from functools import cache
from importlib import resources


@cache
def text() -> str:
    return resources.files("athena").joinpath("pages", "CAN.md").read_text(encoding="utf-8").strip()

"""Reading what a stranger wrote: JSON without tricks, text a person can be shown, numbers that are numbers.
Each value comes out as a new one of our own; what cannot is refused."""

from __future__ import annotations

import json
import unicodedata
from collections.abc import Collection
from typing import Any

from athena.athenas.refused import Refused

#: Signs that take no room or fill it with nothing though Unicode does not call them format signs: the
#: fillers of Hangul, the blank of Braille, the joiners and selectors that change a sign before them.
_UNSEEN = frozenset(
    (0x034F, 0x115F, 0x1160, 0x17B4, 0x17B5, 0x2800, 0x3164, 0xFFA0, *range(0x180B, 0x1810))
).union(range(0xFE00, 0xFE10), range(0xE0100, 0xE01F0))
#: What is no letter: control, format (all that turns the direction is here), private, half of a sign,
#: unassigned.
_NO_SIGN = frozenset(("Cc", "Cf", "Co", "Cs", "Cn"))
_BREAKS = frozenset(("Cc", "Zl", "Zp", "Zs"))
#: Marks above and below one letter: Arabic and Vietnamese use two or three; a tower of them runs over the
#: lines around it.
MARKS_MAX = 3


def json_of(raw: bytes, most: int) -> dict[str, Any]:
    """The JSON object in `raw`. A key said twice is refused: two readers could take it two ways."""
    if len(raw) > most:
        raise Refused("unread")

    def once(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        out = dict(pairs)
        if len(out) != len(pairs):
            raise ValueError("a key is there twice")
        return out

    def never(word: str) -> Any:
        raise ValueError(f"{word} is no JSON")

    try:
        value = json.loads(raw.decode("utf-8"), object_pairs_hook=once, parse_constant=never)
    except (ValueError, RecursionError):
        raise Refused("unread") from None
    if not isinstance(value, dict):
        raise Refused("unread")
    return value


def keys_of(value: Any, needs: Collection[str], may: Collection[str] = ()) -> dict[str, Any]:
    """`value` when it is an object with every key of `needs` and none beyond `may`."""
    if not isinstance(value, dict):
        raise Refused("unread")
    if not set(value) <= {*needs, *may}:
        raise Refused("unknown")
    if not set(needs) <= set(value):
        raise Refused("missing")
    return value


def text_of(value: Any, most: int) -> str:
    """One line of plain text, at most `most` signs: what is not seen is gone, a break is a space."""
    if not isinstance(value, str):
        raise Refused("text")
    out: list[str] = []
    marks = 0
    for sign in unicodedata.normalize("NFC", value[: most * 20]):
        kind = unicodedata.category(sign)
        if kind in _BREAKS:
            out.append(" ")
            marks = 0
        elif kind in _NO_SIGN or ord(sign) in _UNSEEN:
            continue
        elif kind in ("Mn", "Me"):
            marks += 1
            if marks <= MARKS_MAX and out:
                out.append(sign)
        else:
            out.append(sign)
            marks = 0
    return " ".join("".join(out).split())[:most].rstrip()


def whole_of(value: Any, low: int, high: int, kind: str = "number") -> int:
    if type(value) is not int or not low <= value <= high:
        raise Refused(kind)
    return value


def number_of(value: Any, low: float, high: float) -> float:
    """A finite number in its range, to a hundredth of a point, so that reading what was written here gives
    the same again."""
    if type(value) not in (int, float) or value != value:
        raise Refused("number")
    if not -1e6 < value < 1e6:
        raise Refused("outside")
    near = round(float(value), 2)
    if not low <= near <= high:
        raise Refused("outside")
    return int(near) if near == int(near) else near


def numbers_of(value: Any, count: int, low: float, high: float) -> list[float]:
    if not isinstance(value, list) or len(value) != count:
        raise Refused("number")
    return [number_of(v, low, high) for v in value]


def one_of(value: Any, allowed: Collection[str], kind: str) -> str:
    if not isinstance(value, str) or value not in allowed:
        raise Refused(kind)
    return value

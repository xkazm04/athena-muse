"""What a project keeps that is its own, in words: what a changed set would lose, and why a figure is not
known."""

from __future__ import annotations

from collections.abc import Mapping

CODES: Mapping[str, str | tuple[str, str]] = {
    # a changed set that would drop something; `name` is the project's own word
    "own.holds.field": (
        "{n} record still holds something under “{name}”, so it stays.",
        "{n} records still hold something under “{name}”, so it stays.",
    ),
    "own.holds.kind": (
        "{n} of “{name}” is still kept, so it stays.",
        "{n} of “{name}” are still kept, so it stays.",
    ),
    "own.holds.value": "“{name}” still holds something, so it stays.",
    # why a figure is not known, where the project does not say it in its own words
    "own.why.untold": "Nobody has said it yet.",
    "own.why.untold_of": "{what}: nobody has said it yet.",
    "own.why.none": "There is none yet.",
    "own.why.nothing": "Nothing of it is known yet.",
    "own.why.part": "A part of it is not known yet.",
    "own.why.day": "It has no day yet.",
    "own.why.divided": "It would be divided by nothing.",
    "own.why.rule": "It cannot be worked out as it is written.",
    "own.careful": "“{name}” keeps somebody safe, so only the person changes it.",
}

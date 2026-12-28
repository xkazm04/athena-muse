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
    "own.careful": "“{name}” keeps somebody safe, so only the person changes it.",
}

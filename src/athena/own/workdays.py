"""Which days nobody works on, by the project's region. W1.2 builds it."""

from __future__ import annotations


def off(region: str | None, day: str) -> list[str] | None:
    """The public holidays of the year before that day's, its own and the next, for the frame to open a page
    with; None while the region is not known, and then a page says so and counts none (W1.2)."""
    return None

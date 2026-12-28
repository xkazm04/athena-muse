"""Whether a page's code keeps what it promises, read without running it. W1.3 builds it."""

from __future__ import annotations

from athena.contracts import OwnSet, PageFinding, PagePromise


def check(html: str, own: OwnSet, promise: PagePromise) -> list[PageFinding]:
    """One finding for each thing looked at: only kinds, fields, figures and lists the promise names, its
    question's answer shown, nothing from outside, no name, price or limit typed into the code (W1.3)."""
    return []

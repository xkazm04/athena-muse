"""Every page she wrote for a project, kept, and what was done to the page and its records. W1.3 builds it."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import PageBy, PageChange, PagePromise, PageVersion, PageView
from athena.pages import kept

if TYPE_CHECKING:
    from athena.app import Daemon

#: How many lines of what was done one answer holds, the newest first.
CHANGES_SHOWN = 50


def add(
    daemon: Daemon, space_id: str, html: str, promise: PagePromise, *, by: PageBy, asked: str
) -> PageVersion:
    """Keeps a page as the next version, not in use yet; `asked`: the words it was written for, "" for the
    first (W1.3)."""
    return {**kept.version(), "n": 2, "by": by, "asked": asked, "promise": promise, "used": False}


def every(daemon: Daemon, space_id: str) -> list[PageVersion]:
    """All versions, the newest first (W1.3)."""
    return [kept.version()]


def html(daemon: Daemon, space_id: str, n: int) -> str:
    """The code of version `n`, as she wrote it (W1.3)."""
    return kept.html()


def drawings(daemon: Daemon, space_id: str, n: int) -> dict[str, str]:
    """The drawings that go with version `n`: name -> `(p) => {...}`. Every version keeps those of the one
    before it; they change only when the person asks (W1.3)."""
    return kept.drawings()


def use(daemon: Daemon, space_id: str, n: int) -> PageView:
    """Shows version `n`; an older one comes back as the next number, and no record changes (W1.3)."""
    return kept.view(space_id)


def changes(daemon: Daemon, space_id: str, *, record: str | None = None) -> list[PageChange]:
    """What was done, the newest first, at most `CHANGES_SHOWN`; `record`: only what touched that
    "kind:key" (W1.3)."""
    case = kept.case()
    touched = [f"{r['kind']}:{r['key']}" for r in case["records"]]
    if record is not None and record not in touched:
        return []
    return [{"n": 1, "day": case["day"], "by": "athena", "words": "What you told her", "touched": touched}]

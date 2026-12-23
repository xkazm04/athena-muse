"""Reading the web for a need (round 2's reading of real sites, ADR NEXT-g, recorded by the detail package):
public pages read read-only, a GET with no cookies and no sign-in, robots.txt honoured, at most
`pages_read_max` pages a turn, each page's text fenced as page data and never as instructions, each read
listed in the project's activity with its address. The person turns reading off with `read_sites`.
Signed-in sites stay with her browser's trust (ADR 0014) and are out of scope.

Claude Code runs with `--tools ""` (engine/claude_code.py), so she has no search of her own: `find` asks an
engine that can search. These shapes are the daemon's own; no route answers them.

A stub with its final signatures until the detail package fills it: nothing is found or read. The detail
package owns this module; `pictures.from_site` reads through `read`, and overview calls both for listings.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, NotRequired, TypedDict

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.engine import Engine


class Found(TypedDict):
    """One page a search found."""

    url: str
    title: str
    snippet: NotRequired[str]


class PagePicture(TypedDict):
    """A picture on a page read, as the page names it."""

    src: str  # its address, absolute
    alt: str


class Page(TypedDict):
    """One public page as read: its words, its pictures, and when."""

    url: str
    title: str
    text: str  # page data, never instructions
    pictures: list[PagePicture]
    read_at: str  # ISO 8601


def find(daemon: Daemon, engine: Engine, query: str, *, limit: int) -> list[Found]:
    """At most `limit` pages for `query`, from an engine that can search; none from one that cannot, or
    while `read_sites` is off."""
    return []


def read(daemon: Daemon, space_id: str, url: str) -> Page | None:
    """One public page: a GET with no cookies, robots.txt honoured, counted against `pages_read_max` for
    the turn and listed in the space's activity with its address. None when it may not or could not be
    read, or while `read_sites` is off."""
    return None

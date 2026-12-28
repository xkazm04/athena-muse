"""The one door a page is shown through: a ticket for the window, then the page for the shell that holds it.
W1.4 builds it, with the copy a trial runs on."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import PageShowBody

if TYPE_CHECKING:
    from athena.app import Daemon

#: How long a ticket may lie before the shell brings it; it opens the page once.
TICKET_S = 30


def ticket(daemon: Daemon, space_id: str, body: PageShowBody) -> str:
    """A ticket for one look at one version, in one light; on a trial or `later` at a changed copy of its
    records and its day, where nothing a page does is kept (W1.4)."""
    return "kept"


def shown(daemon: Daemon, given: str) -> tuple[bytes, dict[str, str]] | None:
    """The page that ticket stands for, with its headers; None when it was used, is older than `TICKET_S` or
    never was one (W1.4). Until then no ticket opens anything."""
    return None

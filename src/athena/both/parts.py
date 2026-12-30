"""What a project on several computers consists of: one `Part` for each kind of thing in it.

A part says what is here (`scan`), reads one thing (`read`), and writes or removes one that came from another
computer (`write`, `drop`). It compares no versions and asks no computer: `versions.py` does the first,
`sync.py` the second. A **body** is plain JSON that means the same on every computer: no folder, no command,
no sign-in, no id that only this computer knows. What a part leaves out stays as it is here when a body is
written.

Every call is made inside the caller's transaction."""

from __future__ import annotations

from collections.abc import Iterable, Iterator
from typing import TYPE_CHECKING, Any, NamedTuple

if TYPE_CHECKING:
    from athena.app import Daemon

Body = dict[str, Any]


class Bytes(NamedTuple):
    """The file a body stands for: its bytes are here before the body is written."""

    sha256: str
    size: int


class Unfit(Exception):
    """A body this Athena cannot write. It is left out, and the two copies say that they differ."""


class Part:
    kind: str
    #: A thing of this kind is written once and never changes or goes: `scan` answers only what has no
    #: version.
    once = False
    #: Its earlier version is worth keeping when two computers changed it at the same time.
    keeps = False

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        """Everything of this kind that is here, in the order it is to be written elsewhere."""
        raise NotImplementedError

    def read(self, daemon: Daemon, space_id: str, key: str) -> Body | None:
        """One of them as `scan` would answer it; None when it is not here."""
        return next((body for k, body in self.scan(daemon, space_id) if k == key), None)

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        """Puts what came from `device` in the place of what is here. ApiError or `Unfit` when it cannot."""
        raise NotImplementedError

    def drop(self, daemon: Daemon, space_id: str, key: str) -> None:
        """Removes it because it was removed on another computer. Nothing when it is not here."""

    def let_go(self, daemon: Daemon, space_id: str, keys: Iterable[str]) -> Iterator[str]:
        """Those of `keys`, no longer here, that this computer alone let go of (an old exchange swept by its
        own setting): the others keep theirs."""
        return iter(())

    def bytes_of(self, body: Body) -> Bytes | None:
        return None

    def words(self, body: Body) -> tuple[str, str]:
        """(a title, the text) of a version that gave way, for the person to read."""
        return "", ""


class Charge(Part):
    """Which computer does what nobody asked for by hand."""

    kind = "charge"

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        for r in daemon.store.query("SELECT charge FROM both_projects WHERE space_id = ?", (space_id,)):
            yield "", {"device": r["charge"]}

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        to = body.get("device")
        if not isinstance(to, str) or not to:
            raise Unfit("nobody is named")
        daemon.store.run("UPDATE both_projects SET charge = ? WHERE space_id = ?", (to, space_id))


def parts() -> tuple[Part, ...]:
    """In the order they are written: what others name comes first."""
    from athena.both import project, road, things

    return (Charge(), *project.PARTS, *road.PARTS, *things.PARTS)

"""What an exchange is about, as she writes it: one short line before her reply, taken out of her words as
they stream. A reply without one, or one naming nothing there is, was about nothing she was sure of."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import Focus

if TYPE_CHECKING:
    from athena.app import Daemon

OPEN = "<about>"
CLOSE = "</about>"
#: What she writes between them when it is no project's name. A project so named is never meant by it.
FREE = "just talking"
PROJECTS = "all projects"
NEW = "something new"


class Marker:
    """Her words as they stream, without the marker. `words` is what the first one said."""

    def __init__(self) -> None:
        self.words = ""

    def feed(self, delta: str) -> str:  # WP1
        return delta

    def end(self) -> str:  # WP1
        return ""


def without(reply: str) -> str:
    """Her whole reply with every marker taken out."""
    return reply  # WP1


def resolve(daemon: Daemon, words: str) -> Focus | None:
    """What the marker names: a reserved word first, then the one open project by that name."""
    return None  # WP1

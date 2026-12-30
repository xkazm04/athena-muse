"""A twin for a project, proposed by Athena and made by one signature (ADR NEXT-ap1).

Two doors lead here and both end in `make`: the paper of a build-up whose plan calls for a twin
(`buildup.session.sign`), and `twin_add`, which she may ask for in a project's own turn. What is made is a
twin at `setting_up` in that project: it writes to nobody until the person has set it up and it went live.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena.contracts import Card
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon

NAMES: frozenset[str] = frozenset({"twin_add"})


def offered(daemon: Daemon, space_id: str) -> list[dict[str, Any]]:
    """The tool, where it may be asked for: a project of the person's that is open, kept and has no twin."""
    return []


def sign(daemon: Daemon, card: Card) -> str:
    """A signed `twin_add`: the twin is made, or a plain word that one is there already."""
    raise ApiError("bad_request", "that action cannot be signed")


def make(daemon: Daemon, space_id: str, why: str, channels: list[str]) -> str:
    """The new twin's id. `why` and `channels` are where its setup begins, so that nothing the person said
    already is asked again."""
    raise ApiError("bad_request", "a twin cannot be added here yet")

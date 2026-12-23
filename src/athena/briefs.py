"""A project's brief as she proposes it: what its card carries when filed, and what signing it writes."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena.contracts import Card

if TYPE_CHECKING:
    from athena.app import Daemon


def propose(daemon: Daemon, space_id: str, brief: str) -> dict[str, Any]:
    """The args of a `propose_brief` card."""
    return {"brief": brief}


def sign(daemon: Daemon, card: Card) -> str:
    """Writes the signed brief; answers what the card says it did."""
    daemon.spaces.update(card["space_id"], {"brief": card["args"]["brief"]})
    return "The project's brief is changed."

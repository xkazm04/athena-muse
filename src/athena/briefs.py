"""A project's brief as she proposes it: what its card carries when filed, and what signing it writes."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena.codes import said
from athena.contracts import Card
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon


def propose(daemon: Daemon, space_id: str, brief: str) -> dict[str, Any]:
    """The args of a `propose_brief` card: the new brief, and the one it was filed over (`was`)."""
    return {"brief": brief, "was": daemon.spaces.get(space_id)["brief"]}


def sign(daemon: Daemon, card: Card) -> str:
    """Writes the signed brief; answers what the card says it did. A brief changed since the card
    showed it is not written over: the card takes the one there is now and waits for another
    signature (ADR NEXT-D). A card filed without `was` counts any later change of the project."""
    space_id, args = card["space_id"], card["args"]
    space = daemon.spaces.get(space_id)
    now = space["brief"]
    moved = now != args["was"] if "was" in args else space["updated"] > card["created"]
    if moved and now != args["brief"]:
        daemon.gate.amend(card["id"], {"was": now, "moved": True})
        raise ApiError("bad_request", said("cards.brief.moved"))
    daemon.spaces.update(space_id, {"brief": args["brief"]})
    return "The project's brief is changed."

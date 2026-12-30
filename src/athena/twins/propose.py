"""A twin for a project, proposed by Athena and made by one signature (ADR 0205).

Two doors lead here and both end in `make`: the paper of a build-up whose plan calls for a twin
(`buildup.session.sign`), and `twin_add`, which she may ask for in a project's own turn. What is made is a
twin at `setting_up` in that project: it writes to nobody until the person has set it up and it went live.

`twin_add` always files a card. Only a turn of hers in a project may ask for it: not a connected app's, not an
outside agent's or host's lease, not the talk outside any project. A turn that read something from outside
names it on the card (ADR 0064), since a stranger's page may have put the idea there.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena import taint
from athena.browser.actions import Dispatched
from athena.codes import said
from athena.contracts import TWIN_WHY_MAX, Card, ChannelKind, tool_event
from athena.errors import ApiError
from athena.gate import SetAside
from athena.twins.store import CHANNELS, channels_of

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.memory import Source

NAMES: frozenset[str] = frozenset({"twin_add"})

TOOL: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": "twin_add",
        "description": "Propose a twin for this project: a clone of the person that writes messages to other "
        "people in their name and voice. Propose it when the project means writing to people as them time "
        "and again, or when they ask for one; not for reading, planning or a single message, and not again "
        "once they declined, unless they ask. Files a card. Once signed, the twin is in this project and the "
        "two of you set it up; it writes to nobody before that.",
        "parameters": {
            "type": "object",
            "properties": {
                "why": {
                    "type": "string",
                    "description": "One plain sentence to the person: what it would write and to whom, at "
                    f"most {TWIN_WHY_MAX} characters",
                },
                "channels": {
                    "type": "array",
                    "items": {"type": "string", "enum": list(CHANNELS)},
                    "description": "Where it would write; only what the person named",
                },
            },
            "required": ["why"],
        },
    },
}


def offered(daemon: Daemon, space_id: str) -> list[dict[str, Any]]:
    """The tool, where it may be asked for: a project of the person's that is open, kept and has no twin."""
    if space_id == "" or daemon.spaces.is_need(space_id) or daemon.spaces.phase(space_id) == "closed":
        return []
    return [] if daemon.twins.of_space(space_id) is not None else [TOOL]


def act(daemon: Daemon, space_id: str, args: dict[str, Any], source: Source) -> Dispatched:
    """The card, or why there is none; nothing changes here."""
    if daemon.twins.of_space(space_id) is not None:
        return Dispatched(said("cards.twin.there").text, refused=True)
    if not offered(daemon, space_id):
        return Dispatched("A twin can only be added to an open project of the person's.", refused=True)
    if waits(daemon, space_id):
        return Dispatched(
            "A card for a twin waits here already for the person to sign; it is not filed again.",
            refused=True,
        )
    why = args.get("why")
    why = " ".join(why.split()) if isinstance(why, str) else ""
    if not 1 <= len(why) <= TWIN_WHY_MAX:
        return Dispatched(
            f"Say what it would write and to whom in 1 to {TWIN_WHY_MAX} characters. Nothing was filed.",
            refused=True,
        )
    card = file(daemon, space_id, why, channels_of(args.get("channels")), taint.read_by(source))
    return Dispatched(
        "Filed for the person to sign. There is no twin yet.",
        [tool_event("twin_add", card["label"]), {"type": "card", "card": card}],
        card,
    )


def waits(daemon: Daemon, space_id: str) -> bool:
    """A proposal stands in this project already, not signed and not declined."""
    return any(c["action"] == "twin_add" for c in daemon.gate.list("waiting", space_id))


def file(
    daemon: Daemon, space_id: str, why: str, channels: list[ChannelKind], read: str | None = None
) -> Card:
    """The waiting card. `read`: what the turn that asks had read from outside."""
    args: dict[str, Any] = {"why": why, "channels": channels}
    if read is None:
        return daemon.gate.file(space_id, "twin_add", args, said("cards.twin.add", why=why))
    label = said("cards.twin.add.read", why=why, read=read)
    return daemon.gate.file(space_id, "twin_add", {**args, "read": read}, label)


def sign(daemon: Daemon, card: Card) -> str:
    """A signed `twin_add`: the twin is made, or the card is set aside with a plain word when one is there
    already, whoever made it meanwhile."""
    space_id, args = card["space_id"], card["args"]
    try:
        twin_id = make(daemon, space_id, str(args.get("why", "")), channels_of(args.get("channels")))
    except ApiError:
        if daemon.twins.of_space(space_id) is not None:
            raise SetAside(said("cards.twin.there").text) from None
        raise
    daemon.events.publish({"type": "twin_changed", "twin_id": twin_id})
    return said("cards.twin.added").text


def signed(daemon: Daemon, card: Card) -> str | None:
    """What a signature whose end nobody saw came to (ADR 0056): the twin made from this card's own words
    stands in its project. None when that cannot be told, also when the twin there was begun otherwise."""
    from athena.twins import setup

    twin_id = daemon.twins.of_space(card["space_id"])
    why = str(card["args"].get("why", ""))
    if twin_id is None or not any(
        n["id"] == setup.AGREED and n.get("detail", n["label"]) == why
        for n in daemon.twins.sketch(twin_id)["nodes"]
    ):
        return None
    return said("cards.twin.added").text


def make(daemon: Daemon, space_id: str, why: str, channels: list[ChannelKind]) -> str:
    """The new twin's id. `why` and `channels` are where its setup begins, so that nothing the person agreed
    to already is asked again. One write: two signatures at once make one twin, the second is refused. Whoever
    calls this says so to the windows, once its transaction is over."""
    from athena.twins import setup  # its turn runs through `athena.turn`, which offers what is above

    return setup.create(daemon, space_id, setup.begun(why, channels))

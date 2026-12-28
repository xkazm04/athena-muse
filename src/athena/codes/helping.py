"""What work between paired computers says (`athena.swarm.helping`, `away` and `bundle`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # On the computer that helps: the agreement, and why an order is not taken.
    "helping.old_pairing": (
        "{device} is paired without being allowed to work on your projects. "
        "Pair the two computers again and allow it there."
    ),
    "helping.no_device": "That computer is not paired with this one.",
    "helping.not_adopted": "This project was not made from a folder, so there is no code to work on.",
    "helping.no_agents": "Athena cannot contain an agent on this computer yet.",
    "helping.no_test_way": (
        "None of this project's checks can run a single test file, "
        "so nobody could tell whether a piece is done."
    ),
    "helping.no_test_way_for": "None of this project's checks can run these test files: {files}",
    "helping.off": "This computer is not set up to work with other devices.",
    "helping.not_agreed": "That computer has not agreed to work on this repository for this one.",
    "helping.phone": "Only a computer can give work to another one.",
    "helping.busy": "All the agents this computer lends are working.",
    "helping.bad_order": "That order could not be read, so nothing was started.",
    "helping.carries_more": (
        "That order carries something no order may, such as a command. Nothing was started."
    ),
    "helping.other_order": "Another order was given under the same name, so this one was not started.",
    "helping.too_large": "The code is larger than the {mb} MB a paired computer may send.",
    "helping.no_job": "That piece is not known here.",
    "helping.cut_short": "The code did not arrive whole, so nothing was started.",
    # A bundle of commits, on either side.
    "helping.damaged": "The code that came is damaged, so none of it was taken.",
    "helping.more_came": "More came than was asked for, so none of it was taken.",
    "helping.other_parent": "What came was not built on the version it was given, so none of it was taken.",
    "helping.not_there": "The code is built on a version this computer does not have.",
    "helping.not_packed": "The code could not be made ready to travel.",
    # Why work ended on the computer that did it.
    "helping.withdrawn": "The computer that worked on it no longer agrees to.",
    "helping.asker_stopped": "The computer that asked for it stopped it.",
    "helping.closed": "Athena was closed on the computer that worked on it.",
    "helping.not_fetched": "Nobody fetched the result within a day, so it was let go.",
    "helping.broke": "Something went wrong in Athena on the computer that worked on it.",
    # What the agent there is told a piece is called.
    "helping.piece": "A piece for {device}",
    # On the computer that asks.
    "helping.not_reached": "{device} cannot be reached now.",
    "helping.no_key": "{device} is not paired with this computer.",
    "helping.not_known_there": "{device} no longer knows this computer.",
    "helping.not_allowed_there": (
        "{device} does not let this computer work there. "
        "Pair the two computers again and allow it on {device}."
    ),
    "helping.not_agreed_there": "{device} has not agreed to work on this repository.",
    "helping.refused_there": "{device} did not take it: {why}",
    "helping.unclear_there": "{device} answered something Athena could not read.",
    "helping.silent": (
        "{device} was not heard from for {n} minute.",
        "{device} was not heard from for {n} minutes.",
    ),
    "helping.gone_there": "{device} no longer has this piece.",
    "helping.stopped": "It was stopped here.",
    "helping.not_fetched_here": "The result could not be brought here from {device}.",
}

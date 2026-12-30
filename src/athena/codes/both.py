"""What a project on several computers of one person says (`athena.both`, ADR 0206)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # Why it cannot be offered.
    "both.off": "This computer is not set up to work with other devices.",
    "both.no_device": "That computer is not connected with this one.",
    "both.no_memory": (
        "{device} is connected without sharing what Athena remembers. "
        "Connect the two computers again and allow it."
    ),
    "both.older": (
        "Athena on {device} is an older version that does not know this yet. Update her there first."
    ),
    "both.not_known": "What {device} can do is not known yet. Open Athena there first.",
    "both.closed": "A closed project stays on this computer.",
    "both.shared": (
        "This project is shared with other people, and such a project cannot be on two computers yet."
    ),
    "both.not_kept": "Keep this as a project first.",
    # Why an offer is not taken.
    "both.no_offer": "That project is not offered any more.",
    "both.here_already": "This project is on this computer already.",
    "both.not_reached": "{device} cannot be reached now.",
    "both.stale": "How runs work there has changed since you read it. Read it again.",
    "both.other_repo": "That folder holds another project: it did not begin with the same first version.",
    "both.no_folder_there": "This project has no folder on {device}, so none can be named here.",
    # In a project that is on both.
    "both.no_folder": "This project has no folder on your other computers either, so none can be named here.",
    "both.not_on": "This project is only on this computer.",
    "both.goal_elsewhere": "{device} works on this goal, or its result waits there for your signature.",
    "both.no_people": (
        "This project is on two computers of yours. Such a project cannot be shared with people yet."
    ),
}

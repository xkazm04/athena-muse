"""What a project keeps and for how long, what closing it stopped, and what erasing it does (ADR 0049,
`athena.retention`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "retention.erase": (
        "Erasing the project removes all of this from this computer at once. What its model calls cost "
        "stays on the costs page, under no project, and the ids of its facts stay without their words, so "
        "a paired computer cannot bring one back."
    ),
    "retention.elsewhere": (
        "Its memory is not on your paired devices: only core's memory is shared between them."
    ),
    # What it keeps, each kind with how long it stays.
    "retention.what.facts": "facts",
    "retention.what.episodes": "exchanges in her memory",
    "retention.what.trash": "deleted memories",
    "retention.what.past": "facts that held before others",
    "retention.what.turns": "conversation messages",
    "retention.what.cards": "signature cards",
    "retention.what.records": "record revisions",
    "retention.what.files": "files",
    "retention.what.drafts": "old drafts",
    "retention.what.receipts": "receipts of what was done",
    "retention.what.runs": "routine runs",
    "retention.what.notes": "notes left by agents",
    "retention.what.twin": "twin, with its voice, missions and messages",
    "retention.what.front": "versions of its page",
    "retention.what.lab": "design in Think lab, with its points and ideas",
    "retention.what.lab_rounds": "steps of that design",
    "retention.what.consults": "questions put to other models, with their answers",
    "retention.kept.deleted": "until you delete them or erase the project",
    "retention.kept.swept": (
        "{n} day after each was said, then swept",
        "{n} days after each was said, then swept",
    ),
    "retention.kept.trash": "restorable for a day after each was deleted, then gone",
    "retention.kept.past": "until you delete the fact that took their place or erase the project",
    "retention.kept.erased": "until you erase the project",
    "retention.kept.files": "on this computer, until you erase the project",
    "retention.kept.runs": "the last {n} of each routine, until you erase the project",
    # What closing it stopped, and what stands stopped once it is closed.
    "retention.stopped.nothing_new": (
        "Nothing new starts in it: no turn, signed card, mission, routine run or agent."
    ),
    "retention.stopped.routines": (
        "Stopped its routine: past runs stay.",
        "Stopped its {n} routines: past runs stay.",
    ),
    "retention.stopped.agents": (
        "Revoked the access of {n} outside agent.",
        "Revoked the access of {n} outside agents.",
    ),
    "retention.stopped.twin": "Paused its twin: it sends nothing.",
    "retention.stopped.cards": (
        "Withdrew {n} waiting card: the project was closed.",
        "Withdrew {n} waiting cards: the project was closed.",
    ),
    # A withdrawn card's outcome.
    "retention.card.closed": "The project was closed.",
    "retention.card.closed.tried": "The project was closed. It may already have happened.",
    "retention.standing.agents": "No outside agent has access to it.",
    "retention.standing.routines": ("Its routine is stopped.", "Its {n} routines are stopped."),
    "retention.standing.twin": "Its twin sends nothing.",
}

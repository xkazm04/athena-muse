"""The words of an open-ended project's refusals (LIFECYCLE.md, 6): adopting a folder, making one for an
idea (ADR 0104) and changing its roadmap. Each is said with `said()` where it is raised."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # POST /adopt
    "openwork.adopt.path": "Give the folder's full path.",
    "openwork.adopt.missing": "There is no folder at that path.",
    "openwork.adopt.wide": "That is a whole drive or your home folder. Point at one project's folder.",
    "openwork.adopt.data": (
        "Athena keeps her own data there, and a project's folder stays apart from it. "
        "Point her at another folder."
    ),
    "openwork.adopt.git": "Git is not installed on this computer, so she cannot work on a folder.",
    "openwork.adopt.top": (
        "That folder is not the top of a git repository. A run works on a branch of its own, "
        "so she needs one."
    ),
    "openwork.adopt.commit": "That repository has no commit yet. Make one, then point her at it.",
    "openwork.adopt.taken": "That folder is already the project {name}.",
    # POST /buildups/{id}/folder, and the signature that makes it
    "openwork.idea.first": "Say first where it is built.",
    "openwork.idea.settled": "Where it is built is settled already.",
    "openwork.idea.name": "Give it a name of 1 to 40 characters.",
    "openwork.idea.drive": "There is no such drive on this computer.",
    "openwork.idea.there": (
        "There is something at that place already. Pick another place, or say that it has a folder."
    ),
    "openwork.idea.signs": 'A folder here cannot have any of these in its name: < > : " | ? *',
    "openwork.idea.long": "That path is too long. Pick a place nearer to the top of the drive.",
    "openwork.idea.unmade": "The folder could not be made: {reason}. Nothing was left there.",
    "openwork.idea.left": (
        "The folder could not be made: {reason}. Something of it is still at {folder}. Delete it yourself, "
        "or pick another place."
    ),
    # the onboarding
    "openwork.onboard.consent": "Choose one of the two. She never takes this one from words.",
    "openwork.onboard.drafting": "She is drafting the goals from your answers. Sign when they are there.",
    # GET and POST /spaces/{id}/roadmap
    "openwork.roadmap.running": "A run is working on that goal. Stop the run first.",
    "openwork.roadmap.review": (
        "A run of that goal waits for your signature. Sign or decline its merge first."
    ),
    "openwork.roadmap.orphan": "A priority still has goals under it. Move or drop them first.",
    "openwork.roadmap.no_work": "There is no earlier work of that goal to go on from.",
    "openwork.roadmap.stale": "The roadmap changed since you read it. Read it again.",
    # POST /spaces/{id}/roadmap/draft, and its draft in the background
    "openwork.draft.not_open": "Only an open-ended project has a roadmap.",
    "openwork.draft.folder": "Its roadmap comes from reading its folder, when you adopted it.",
    "openwork.draft.has": "It has a roadmap already. Change it in place.",
    "openwork.draft.failed": "She could not draft a roadmap: {reason}",
}

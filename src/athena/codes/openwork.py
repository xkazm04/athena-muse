"""The words of an open-ended project's refusals (LIFECYCLE.md, 6): adopting a folder and changing its
roadmap. Each is said with `said()` where it is raised."""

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
        "Athena keeps her own data there, and writes nothing into a project's folder. "
        "Point her at a folder apart from it."
    ),
    "openwork.adopt.git": "Git is not installed on this computer, so she cannot work on a folder.",
    "openwork.adopt.top": (
        "That folder is not the top of a git repository. A run works on a branch of its own, "
        "so she needs one."
    ),
    "openwork.adopt.commit": "That repository has no commit yet. Make one, then point her at it.",
    "openwork.adopt.taken": "That folder is already the project {name}.",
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

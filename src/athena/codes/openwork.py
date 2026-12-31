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
    "openwork.adopt.git": (
        "The program that keeps the versions of a folder is not on this computer, so she cannot work on one."
    ),
    "openwork.adopt.top": (
        "That folder has no history of versions yet, or is a part of one that has. "
        "Point her at the folder that holds the whole project."
    ),
    "openwork.adopt.commit": (
        "The history of that folder holds no version yet, so there is nothing to start from."
    ),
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
    "openwork.onboard.no_option": "Those words choose none of the options here. Choose one, or say it again.",
    "openwork.onboard.drafting": "She is drafting the goals from your answers. Sign when they are there.",
    # GET and POST /spaces/{id}/roadmap
    "openwork.roadmap.running": "A run is working on that goal. Stop the run first.",
    "openwork.roadmap.review": (
        "A finished piece for that goal waits for your signature. Put it in or leave it out first."
    ),
    "openwork.roadmap.orphan": "A priority still has goals under it. Move or drop them first.",
    "openwork.roadmap.no_work": "There is no earlier work of that goal to go on from.",
    "openwork.roadmap.stale": "The roadmap changed since you read it. Read it again.",
    # GET and POST /spaces/{id}/versions (ADR 0173)
    "openwork.versions.kept": "What you changed is kept.",
    "openwork.versions.kept_as": "What you changed is kept, as version {version}.",
    "openwork.versions.nothing": "There was nothing of yours to keep.",
    "openwork.versions.back": "Back to version {to}, as version {version}. The ones in between stay.",
    "openwork.versions.back_day": "Back to how it was on {day}, as a new version. The ones in between stay.",
    "openwork.versions.same": "That version holds the same files as the one you have now.",
    "openwork.versions.untouched": "Not touched, because it is never kept in a version: {files}.",
    "openwork.versions.gone": "That version is not there any more.",
    "openwork.versions.shown": "The folder shows the project's main state again.",
    "openwork.versions.aside": "What you had changed in the other state is kept apart, under {name}.",
    "openwork.versions.stuck": (
        "That did not work, and nothing was changed. Another program may be holding a file open. "
        "Close it, then try again."
    ),
    # POST /spaces/{id}/roadmap/draft, and its draft in the background
    "openwork.draft.not_open": "Only an open-ended project has a roadmap.",
    "openwork.draft.folder": "Its roadmap comes from reading its folder, when you adopted it.",
    "openwork.draft.has": "It has a roadmap already. Change it in place.",
    "openwork.draft.failed": "She could not draft a roadmap: {reason}",
    # GET /spaces/{id}/roadmap, while she may write further goals and wrote none (ADR 0216)
    "openwork.refill.nothing": (
        "She finds nothing left to do for {priority}. {next} would be next. "
        "Move it to the top if she is to go on with it."
    ),
    "openwork.refill.nothing_last": (
        "She finds nothing left to do for {priority}. Say what comes next as a new priority."
    ),
    "openwork.refill.same": (
        "She thought of no new goal that an agent can do alone. She looks again later, or write one yourself."
    ),
    "openwork.refill.full": (
        "The roadmap holds {n} goals, and she fills it no further. There is still room for yours."
    ),
    "openwork.refill.failed": "She could not write further goals, and tries again later: {reason}",
    "openwork.refill.folder": "She could not write further goals: the project's folder is not there.",
}

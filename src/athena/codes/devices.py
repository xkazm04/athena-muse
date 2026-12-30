"""Why setting up the person's devices came to a stop (`athena.peer.setup`), for `GET /devices`; and why a
line of the check of a connection does not work or is not ready (`athena.peer.check`). `{device}` is the
other computer's name."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "devices.setup.not_installed": (
        "Tailscale was to be installed, and after {n} minute it is not here. Windows may have asked "
        "something nobody answered, or the download did not come through. Try that step again.",
        "Tailscale was to be installed, and after {n} minutes it is not here. Windows may have asked "
        "something nobody answered, or the download did not come through. Try that step again.",
    ),
    "devices.setup.not_signed_in": (
        "The sign-in to Tailscale was started, and after {n} minute this computer is not signed in. Its "
        "page in the browser may still wait for you. If it is gone, try that step again.",
        "The sign-in to Tailscale was started, and after {n} minutes this computer is not signed in. Its "
        "page in the browser may still wait for you. If it is gone, try that step again.",
    ),
    # The check: reaching each other.
    "devices.check.not_finished": "The connection was not finished. Approve it on {device} too.",
    "devices.check.removed_there": "{device} no longer knows this computer. Connect the two again.",
    "devices.check.no_answer": "{device} did not answer. Open Athena there.",
    "devices.check.another_there": "Another computer answers in the place of {device}.",
    "devices.check.not_lately": "{device} did not reach this computer lately.",
    "devices.check.not_tried": "This could not be tried, because {device} did not answer.",
    "devices.check.not_reached_from": (
        "{device} does not reach this computer. Open Set up with Athena here, so that Windows lets it in."
    ),
    # The two versions.
    "devices.check.older_there": "Athena on {device} is older than on this computer. Update it there.",
    "devices.check.older_here": "Athena on this computer is older than on {device}. Update it here.",
    "devices.check.versions_differ": "The two versions of Athena differ, and they understand each other.",
    "devices.check.too_old": "Athena on {device} is too old for this. Update it there.",
    # A message.
    "devices.check.no_messages": "{device} does not take messages from this computer.",
    "devices.check.no_model": "Athena on {device} has no model to think with yet.",
    "devices.check.busy": "Athena on {device} is busy right now. Check again in a minute.",
    "devices.check.no_words": "Athena on {device} did not finish her answer.",
    "devices.check.answer_late": "Athena on {device} has not answered in time.",
    # Memory.
    "devices.check.memory_not_shared": "This computer does not share its memory with {device}.",
    "devices.check.memory_not_shared_there": "{device} does not share its memory with this computer.",
    "devices.check.memory_not_fetched": "{device} did not fetch what was remembered here.",
    "devices.check.memory_not_gone": "{device} has not forgotten yet what was forgotten here.",
    # Apps and work.
    "devices.check.apps_not_allowed": "{device} does not let this computer use its apps.",
    "devices.check.no_app": "{device} offers no app yet.",
    "devices.check.work_kept_here": "This computer is set to keep everything on it.",
    "devices.check.work_not_allowed": "{device} does not let this computer give it work.",
    "devices.check.work_not_agreed": (
        "No project was agreed on yet that {device} works on for this computer."
    ),
    "devices.check.work_not_here": "The project agreed on {device} is not on this computer.",
    "devices.check.work_not_now": "{device} takes no work now: {why}",
    "devices.check.work_ready": "{device} would take a piece. None was sent.",
    # Anything else.
    "devices.check.unclear": "{device} answered something Athena could not use.",
    "devices.check.broke": "Something went wrong in Athena here, so this could not be tried.",
}

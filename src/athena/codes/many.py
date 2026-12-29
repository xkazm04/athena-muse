"""The words of the look over all projects (ADR 0189): why a folder is not looked over, and why the list was
not changed."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "many.path": "Give the folder's full path.",
    "many.missing": "There is no folder at that path.",
    "many.wide": "That folder holds everything on this computer. Choose the one your projects lie in.",
    "many.data": "Athena keeps her own data there. Choose the folder your projects lie in.",
    "many.one": "That folder is one project by itself. Choose the folder it lies in, beside the others.",
    "many.slow": "That folder did not answer in time. If it is on another computer, turn that on first.",
    "many.broke": "The look broke off. Try again.",
    "many.busy": "She is still looking. Wait until she is done, or stop her.",
    "many.gone": "The list has changed meanwhile. Here it is as it stands now.",
    "many.name": "Give it a name.",
    "many.none": "Tick at least one project first.",
    "many.signed": "She looks after it already.",
    "many.reading": "She is reading it now.",
    "many.unread": "She could not make sense of what lies there.",
    "many.away": "The folder is not there any more. It was moved, renamed or its disk is not connected.",
    "many.engine": "{reason}",
    "many.other": "Your engine is another one now, and these words would go to {provider}. Go on only if you "
    "agree to that.",
    "many.held": "The plan she thinks with is nearly used up. She goes on when there is room again.",
    "many.never": "She does not open that folder.",
}

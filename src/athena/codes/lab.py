"""The words of Think lab (`athena.lab`): what is not there any more, and what a design cannot use yet."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "lab.none": "There is no design here.",
    "lab.sentence": "Say what you want to design, in at most {most} characters.",
    "lab.ask_gone": "That question is not waiting any more.",
    "lab.option_gone": "That answer no longer fits the design.",
    "lab.draft_gone": "There is no draft of hers there any more.",
    "lab.idea_gone": "That idea is not waiting any more.",
    "lab.nothing_back": "There is nothing to take back.",
    # The person's own words, and what they pointed at.
    "lab.words": "Say it in at most {most} characters.",
    "lab.words.busy": "Athena is still reading what you said before.",
    "lab.words.stopped": "You stopped her, so nothing changed.",
    "lab.words.overtaken": "You took a step back while Athena read this, so nothing changed. Say it again.",
    "lab.words.unread": "Athena could not turn this into changes, so nothing changed. Say it another way.",
    "lab.about_gone": "What you pointed at is not in the design any more.",
    # What she could not prepare, and why.
    "lab.trouble.asks": "Athena could not prepare the next question.",
    "lab.trouble.drafts": "Athena could not draft ahead.",
    "lab.held.plan": "Your plan is nearly used up, so Athena prepares nothing until there is room.",
    "lab.held.budget": "This month's budget is used up, so Athena prepares nothing until there is room.",
    # What a design may use beside the model, and why not.
    "lab.pictures.none": "Athena does not draw for a design yet.",
    "lab.search.none": "Athena does not look things up on the web for a design yet.",
}

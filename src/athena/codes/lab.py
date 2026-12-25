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
    # What a design may use beside the model, and why not.
    "lab.pictures.none": "Athena does not draw for a design yet.",
    "lab.search.none": "Athena does not look things up on the web for a design yet.",
}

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
    "lab.part_gone": "That part of what she would change is not waiting any more.",
    "lab.sheet_empty": "There is nothing to write a page from yet.",
    "lab.nothing_back": "There is nothing to take back.",
    # The person's own words, and what they pointed at.
    "lab.words": "Say it in at most {most} characters.",
    "lab.words.busy": "Athena is still reading what you said before.",
    "lab.words.stopped": "You stopped her, so nothing changed.",
    "lab.words.overtaken": "You took a step back while Athena read this, so nothing changed. Say it again.",
    "lab.words.unread": "Athena could not turn this into changes, so nothing changed. Say it another way.",
    "lab.about_gone": "What you pointed at is not in the design any more.",
    # The tool the thing is built with, beside the design.
    "lab.beside.address": "That tool has to be on this computer: http://127.0.0.1 and its port.",
    "lab.beside.none": "Nothing answers at {at}. Is it open?",
    "lab.beside.other": "What answers at {at} is not the tool Athena knows.",
    "lab.beside.refused": "It did not take this. It says: {why}",
    "lab.beside.game": "Choose the game this design is for.",
    "lab.beside.unset": "This design stands beside no tool.",
    "lab.beside.gone": "That decision is not there any more.",
    # A call she ended herself, on the ledger: nobody pressed Stop.
    "lab.overtaken": "Your next step made this unnecessary.",
    # What she could not prepare, and why.
    "lab.trouble.asks": "Athena could not prepare the next question.",
    "lab.trouble.drafts": "Athena could not draft ahead.",
    "lab.trouble.map": "Athena could not put what you said on the map yet. Nothing you said is lost.",
    "lab.trouble.sheet": "Athena could not write the page.",
    "lab.trouble.beside": "Athena could not compare the two.",
    "lab.trouble.reach": "Athena could not go through what this touches.",
    "lab.trouble.lookup": "Athena could not use what she looked up.",
    "lab.trouble.query": "Athena could not put this into a search. Say another way what to look up.",
    "lab.trouble.nothing": "Athena looked up “{query}” and found no page she could read.",
    "lab.held.plan": "Your plan is nearly used up, so Athena prepares nothing until there is room.",
    "lab.held.budget": "This month's budget is used up, so Athena prepares nothing until there is room.",
    # What a design may use beside the model, and why not.
    "lab.pictures.off": "Pictures for a design are off in Settings.",
    "lab.pictures.full": (
        "This design has had the one picture you allow. The limit is in Settings.",
        "This design has had the {n} pictures you allow. The limit is in Settings.",
    ),
    "lab.pictures.held": "The plan that draws is nearly used up, so nothing is drawn until there is room.",
    "lab.search.off": "Looking things up for a design is off in Settings.",
}

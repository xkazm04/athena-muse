"""The words of the layer under a checklist line (COMPOSITION.md 4, 6) and of its pictures: why a layer was
not composed, why an option could not be chosen, and why no picture was drawn."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # the layer under a line (needs/detail.py)
    "detail.no_line": "That line is not in this need or project any more.",
    "detail.no_layer": "That line has no layer under it.",
    "detail.not_composed": "Its layer has not been composed yet.",
    "detail.no_option": "There is no option “{option}” in this layer.",
    "detail.not_choose": "Only a layer of options has one to choose.",
    "detail.engine": "The model could not compose it: {why}",
    "detail.unread": "Its layer came back in a form that could not be read.",
    "detail.busy": "Its layer is being composed already.",
    # its pictures (pictures/)
    "pictures.unknown": "That picture is not kept here.",
    "pictures.generate.off": "Generated pictures are off in Settings.",
    "pictures.generate.none": "No picture tool is connected. Choose one in Settings.",
}

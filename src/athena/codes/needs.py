"""The words of a need answered once: why the offer to keep it, and what a need refuses."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "needs.why.static": "You will likely come back to this, and a project keeps the figures and the parts.",
    "needs.why.open": "This goes on for months, with more to do than one answer holds.",
    "needs.not_one": "That is not a need waiting to be kept.",
    "needs.nothing_kept": "Nothing is remembered from a need you have not kept.",
    "needs.not_shared": "Keep this need as a project before sharing it.",
}

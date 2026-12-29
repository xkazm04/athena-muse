"""What a project keeps that is its own, in words: what a changed set would lose, why a figure is not
known, and why a press or an Undo is not kept."""

from __future__ import annotations

from collections.abc import Mapping

CODES: Mapping[str, str | tuple[str, str]] = {
    # a changed set that would drop something; `name` is the project's own word
    "own.holds.field": (
        "{n} record still holds something under “{name}”, so it stays.",
        "{n} records still hold something under “{name}”, so it stays.",
    ),
    "own.holds.kind": (
        "{n} of “{name}” is still kept, so it stays.",
        "{n} of “{name}” are still kept, so it stays.",
    ),
    "own.holds.value": "“{name}” still holds something, so it stays.",
    # why a figure is not known, where the project does not say it in its own words
    "own.why.untold": "Nobody has said it yet.",
    "own.why.untold_of": "{what}: nobody has said it yet.",
    "own.why.none": "There is none yet.",
    "own.why.nothing": "Nothing of it is known yet.",
    "own.why.part": "A part of it is not known yet.",
    "own.why.day": "It has no day yet.",
    "own.why.divided": "It would be divided by nothing.",
    "own.why.rule": "It cannot be worked out as it is written.",
    "own.careful": "“{name}” keeps somebody safe, so only the person changes it.",
    # a sentence typed under the page, or an entry she carries on
    "own.say.busy": "Athena is still reading what came before. Your words stay here.",
    "own.say.unread": "Athena could not put her answer into the page. Nothing was changed.",
    "own.say.moved": "The page changed while Athena was reading. Nothing was changed; send it again.",
    "own.say.trying": "A change to the page is still being tried. Send this when it is there.",
    "own.take.gone": "That file is not there any more.",
    "own.say.over": "This does not wait any more.",
    # a press on the page that is not kept, and an Undo that is not done
    "own.act.promise": "The page may not change this.",
    "own.act.old": "The page has changed meanwhile. Open it again.",
    "own.act.taken": "There was one of that name already. Undo brings it back.",
    "own.act.sure": "“{name}” keeps somebody safe. It is changed once you say you are sure.",
    "own.undo.gone": "That can no longer be taken back.",
    "own.undo.later": "“{words}” came after it and changed the same. Take that back first.",
    "own.undo.after": "Something changed the same after it. Take that back first.",
}

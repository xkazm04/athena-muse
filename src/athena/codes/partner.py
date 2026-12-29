"""The words she says first outside any project, and what came of a task handed over (ADR 0119)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # the day's opening
    "partner.opening.calm": "Nothing waits for you today.",
    "partner.opening.waiting": (
        "{name}: {n} thing waits for your signature.",
        "{name}: {n} things wait for your signature.",
    ),
    "partner.opening.day": "{name}: something on its page has its day today.",
    "partner.opening.finds": (
        "{name}: {n} new find since you looked.",
        "{name}: {n} new finds since you looked.",
    ),
    "partner.opening.silent": (
        "{name} has been quiet for {n} day.",
        "{name} has been quiet for {n} days.",
    ),
    "partner.opening.goal": '{name}: the next goal is "{goal}".',
    "partner.opening.first": "I would start with {name}.",
    # speaking first during the day
    "partner.nudge.silent": (
        "{name} has been quiet for {n} day. Shall we look at it?",
        "{name} has been quiet for {n} days. Shall we look at it?",
    ),
    "partner.nudge.waiting": (
        "{name} has waited {n} hour for your signature.",
        "{name} has waited {n} hours for your signature.",
    ),
    "partner.nudge.day": "{name}: something on its page has its day today.",
    "partner.nudge.tomorrow": "{name}: something on its page has its day tomorrow.",
    # a task handed over to a project
    "partner.hand.card": "Hand this to {name}: {task}",
    "partner.hand.started": "Handed to {name}. It is being worked on there.",
    "partner.hand.done": "{name} finished what you handed over.",
    "partner.hand.waits": (
        "{name} finished what you handed over. {n} thing waits for your signature there.",
        "{name} finished what you handed over. {n} things wait for your signature there.",
    ),
    "partner.hand.stopped": "{name} stopped before it finished what you handed over. Open it to see why.",
    "partner.hand.busy": "{name} is busy with another talk now. Sign again once it is done.",
    "partner.hand.closed": "{name} is closed to this conversation, so nothing was handed over.",
    "partner.focus.running": "Her reply is still coming; say what it was about once it is there.",
    "partner.focus.closed": "That project is closed to this conversation.",
}

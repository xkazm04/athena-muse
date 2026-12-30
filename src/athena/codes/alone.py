"""What Athena did on her own (`athena.portfolio.alone`): a schedule's looks, a night's work, what she kept
or let go of in her memory, and what she read or sent. In the past tense: the list goes back for years."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # a schedule's look
    "alone.look.nothing": ("Looked, and there was nothing new", "Looked {n} times in a row, nothing new"),
    "alone.look.found": "New or changed: {newest}",
    "alone.look.found_more": (
        "New or changed: {newest}, and one more",
        "New or changed: {newest}, and {n} more",
    ),
    "alone.look.count": (
        "Found one thing that is new or changed",
        "Found {n} things that are new or changed",
    ),
    "alone.look.cards": ("Put one thing before you to sign", "Put {n} things before you to sign"),
    "alone.look.start": (
        "Looked for the first time: one thing was there already",
        "Looked for the first time: {n} things were there already",
    ),
    "alone.look.partial": "Stopped part way, with nothing new until then",
    "alone.look.failed": "Looked, and it did not work",
    "alone.look.unread": "The page could not be read",
    "alone.look.moved": "The page had moved to another address",
    "alone.look.signed_out": "Could not look: the site asked to sign in again",
    "alone.look.no_browser": "Could not look: her browser was closed",
    "alone.look.no_engine": "Could not look: she had no engine to work with",
    "alone.look.budget_reached": "Did not look: the monthly budget was reached",
    "alone.look.again": ("{what}", "{what} ({n} times in a row)"),
    # a night's work on a goal
    "alone.run.running": "Is working on it",
    "alone.run.review": "Built a piece, which waits for your signature",
    "alone.run.done": "Built a piece, and you put it in",
    "alone.run.put_in": "Built a piece, and put it in on your word",
    "alone.run.declined": "Built a piece, and you left it out",
    "alone.run.nothing": "Worked on it and changed nothing",
    "alone.run.stopped": "Stopped before it was done. {why}",
    "alone.run.failed": "Did not get it done. {why}",
    "alone.run.unsaid": "Did not get it done",
    # her memory
    "alone.memory.kept": "Kept: {fact}",
    "alone.memory.reworded": "Kept a fact that you have put in your own words since: {fact}",
    "alone.memory.replaced": "Kept: {fact} (until then: {was})",
    "alone.memory.ended": "Let go of what was no longer so: {fact}",
    # what she read or sent
    "alone.page.read": 'Read "{title}" on {site}',
    "alone.page.unread": "Could not read a page on {site}",
    "alone.act.to": "{what}, to {target}",
    "alone.act.put_in": "Put in, on your word: {what}",
    "alone.act.failed": "{what}. It did not go: {why}",
    "alone.act.unknown": "{what}. Whether it went is not known",
}

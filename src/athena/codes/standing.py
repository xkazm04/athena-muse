"""The words of a static project's schedules (LIFECYCLE.md, 5): the refusals of a schedule that cannot
be set, the lines of what changed since the person looked, and what Windows would not do."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "standing.once": "Keep this need as a project first; nothing runs for a need answered once.",
    "standing.name": "Give the schedule a name of at most {max} characters.",
    "standing.url": "Give the page's address, at most {max} characters, starting with http:// or https://.",
    "standing.sites_full": "This project already trusts {max} sites, the most it may hold.",
    "standing.ask": "Say what to keep, in at most {max} characters.",
    "standing.when": "Choose one: every so many minutes, or a time of day.",
    "standing.every": "A schedule runs at most every {least} minutes.",
    "standing.at": "Give the time of day as HH:MM, like 09:00.",
    "standing.full": (
        "This project already has {n} schedule, the most it may hold.",
        "This project already has {n} schedules, the most it may hold.",
    ),
    "standing.not_schedule": "Only a schedule can be removed; this routine belongs to the project.",
    # the signature for a schedule's site
    "standing.trust.done": "{site} is trusted in this project; its schedules run from now.",
    "standing.trust.unneeded": "No schedule reads this site any more, so nothing was changed.",
    # a site that moved
    "standing.moved.card": (
        'Let Athena open and read {to} in this project? The page of the schedule "{name}" moved there '
        "from {was}. Clicking, filling in and sending there still wait for your signature."
    ),
    "standing.moved.back": "The page answers at its old address again, so nothing was changed.",
    # when a schedule runs
    "standing.when.every": ("every minute", "every {n} minutes"),
    "standing.when.at": "every day at {at}",
    # what changed since the person looked: a schedule's or a routine's runs, and dates come due
    "standing.since.ran": ("Checked once, new: {new}", "Checked {n} times, new: {new}"),
    "standing.since.partial": "Its last run stopped part way",
    "standing.since.failed": "Its last run did not work",
    "standing.since.start": "A starting point: {n} already there",
    "standing.finds.notice": ("{name}: {n} new or changed", "{name}: {n} new or changed"),
    "standing.since.changed": "was {was}, now {now}",
    "standing.since.unread": "Its page could not be read",
    "standing.since.moved": "Its page moved to another address",
    "standing.since.blind": (
        "May have stopped working: it used to list items and the last {n} runs saw none"
    ),
    "standing.since.signed_out": "Could not run: the site asked to sign in again",
    "standing.since.no_browser": "Could not run: her browser was closed",
    "standing.since.no_engine": "Cannot run: she has no engine to work with. Choose one in Settings",
    "standing.since.budget_reached": "Waiting: the monthly budget is reached. Raise it in Settings",
    "standing.since.request": "A request came due",
    "standing.since.commitment": "A promise came due",
    "standing.since.event": "On the calendar",
    # the computer kept awake
    "standing.awake.unavailable": "Athena cannot keep this computer awake.",
    # the Windows Task Scheduler entry
    "standing.backstop.unavailable": "Windows Task Scheduler is not available to Athena here.",
    "standing.backstop.refused": "Windows did not take the entry: {why}",
    "standing.backstop.kept": "Windows did not remove the entry: {why}",
}

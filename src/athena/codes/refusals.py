"""The words of a refusal: what a 4xx or 5xx answers in `reason`, beside its `reason_code`.

A refusal whose reason is one of these sentences word for word carries its code without its caller
naming it (`athena.errors.ApiError`); one with values is said with `said()` where it is raised."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # A closed project, and what it refuses (`spaces.ensure_open`, `admission.admit`).
    "refusals.closed": "This project is closed, so {doing}. A closed project can only be erased.",
    "refusals.doing.turns": "Athena takes no new turns in it",
    "refusals.doing.start": "nothing starts in it",
    "refusals.doing.runs": "no agent runs in it",
    "refusals.doing.tools": "no tool runs in it",
    "refusals.doing.agents": "no agent can connect to it",
    "refusals.doing.grow": "it cannot grow",
    "refusals.doing.apps": "no app can be connected to it",
    "refusals.doing.share": "it cannot be shared",
    "refusals.doing.invite": "nobody new is invited to it",
    "refusals.doing.admit": "nobody new is let in",
    "refusals.doing.replay": "no replay runs in it",
    "refusals.doing.clients": "no outside client can be given access to it",
    "refusals.doing.routines": "its routines do not run",
    "refusals.doing.fact": "no fact is kept in it; decline the card instead",
    "refusals.doing.move": "no fact is moved into it",
    "refusals.doing.signed": "nothing signed in it runs; decline the card instead",
    "refusals.doing.missions": "its twin takes no new missions",
    "refusals.doing.sends": "its twin drafts and sends nothing",
    "refusals.doing.rehearse": "its twin starts nothing new: no rehearsal",
    "refusals.doing.live": "its twin cannot go live",
    "refusals.doing.twin": "its twin starts nothing new",
    "refusals.doing.schedules": "no schedule is set in it",
    "refusals.doing.lab": "its design no longer changes",
    "refusals.closed.stays": "A closed project stays closed; it can only be erased.",
    "refusals.closed.develop": (
        "This project is closed, and a closed project stays closed. It can only be erased."
    ),
    "refusals.deliver_first": "Deliver the project first: a project is closed after its delivery.",
    "refusals.develop.deliver": "Develop comes at delivery: deliver the project first.",
    "refusals.gone": "that project is not there",
    "refusals.projects_full": (
        "{n} project is open, the most the setting allows. Close or erase one, or raise the limit.",
        "{n} projects are open, the most the setting allows. Close or erase one, or raise the limit.",
    ),
    # Athena is busy: try again when she is done.
    "refusals.busy.asked": "Athena is answering someone now; ask again in a minute",
    "refusals.busy.erasing": "this project is being erased",
    "refusals.busy.here": "Athena is working in this project; try again when she is done",
    "refusals.busy.reading": "Athena is still reading this; try again when she is done",
    "refusals.busy.this": "Athena is still working on this; try again when she is done",
    "refusals.busy.answering": "Athena is still answering; try again when she is done",
    "refusals.busy.working": "Athena is working; try again when she is done",
    "refusals.busy.twin": "Athena is still working on this twin; try again when she is done",
    "refusals.busy.routine": "That routine is running already",
    "refusals.busy.someone": "Athena is answering someone in that project now; try again in a minute",
    "refusals.busy.last": "Athena is still working on the last thing you asked; wait for it",
}

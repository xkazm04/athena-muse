# 0215 - Several projects at once, and an agent no sandbox can hold where the person let it

Status: accepted
Date: 2026-12-31

## Context

One run went at a time over all projects, at night only. A person who wants five projects pushed forward for hours, with
nobody there, had one agent at work on a computer with 20 cores. Claude Code cannot be contained on Windows, so a project
that asks for a sandbox had Codex alone.

## Decision

1. **One run in a project, as many projects at once as set** (`runs_at_once`, 1). A swarm holds its own project, and a place
   while it works. With 1 all is as it was: a swarm that only waits keeps every run out then, too.
2. **A place is taken, room is asked.** What begins by itself asks the gate ([ADR 0217](0217-one-gate-and-a-ceiling-for-what-works.md))
   and waits a minute (`START_APART_S`) after another start. A person who presses is held to the places alone. Nothing that
   works is ever paused or ended for room.
3. **The project left longest goes first**, one start a look. So each of five projects with three places begins before four
   others have, in any order of ends (`tests/test_several_orders.py`).
4. **By day too** (`runs_by_day`): the window never closes and a "night" is the 24 hours from `night_from_hour`. One name, one
   number of runs and one report for each, so nothing beside it had to learn a second kind of time.
5. **The agent with more of its plan left first** (`agents_even`), read anew after each start; an unknown reading leaves the
   person's order. An agent that broke is left out for the night, by day for an hour, and no longer than until other work of it
   ends well.
6. **Open work is two consents.** `open_agents`: an agent that no sandbox here *can* hold may work without one; one whose
   sandbox merely fails may not. `PutsIn.open`: such work goes in by the word too. Each is given by one route, crosses to no
   other computer, and is taken back at once; every other rule of [ADR 0213](0213-finished-work-goes-in-by-a-standing-word.md) stands.
7. **The other maker reads open work** where the project's engine is of the maker that did it, the other agent is one of the
   project's (so its maker has this code by the person's choice, [ADR 0135](0135-a-consult-asks-once-on-the-persons-press-and-applies-nothing.md)) and is
   signed in. Without an answer from it the project's own engine reads.

## Consequences

- Starts, merges and the writing down of an end still take turns over all projects. Sending a piece holds a start up for two
  minutes at most; what agents and checks do is never held up.
- Two projects on one repository share its guard: what an agent of one plants there is put back and named on both, and holds
  both pieces back from going in by themselves. While their runs overlap without a gap, a git setting the person changes there
  is put back as well.
- A run that is going on when its permission is taken back ends as any other, or by Stop. What it made is not tried again
  without a sandbox, so it cannot be signed where that is needed until the person agrees anew.
- A swarm that goes on from a pause just as a run begins may be one project more than set, until one of them ends.
- Turned down: a queue of its own (the roadmaps are the queue), and refusing a second run on one repository.

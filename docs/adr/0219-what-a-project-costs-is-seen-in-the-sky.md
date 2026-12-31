# 0219 - What a project costs is seen in the sky, and its limit is a bead on a line

Status: accepted, as a prototype the owner tries
Date: 2026-12-31

## Context

The daemon has kept a monthly limit for each project since ADR 0043, but no page set one or showed what a project had cost.
The owner asked how this could live on the page of all projects and in its sky, and not as another form in Settings.

## Decision

1. **One read for all of them.** `GET /spend/projects` answers every project's month, what is held, its limits, and what
   its plan calls would have cost.
2. **The sky can show it in place of the roads.** With "What it costs" the ring round a star is what is spent of its limit,
   dotted without a limit. Only projects with a figure say one, and Athena says the sum and which is closest to its limit.
3. **The sky stays calm otherwise.** Among the roads only a project that has used 80 % of its limit has a thin amber line.
4. **The limit is set where one talks about the project:** a line with what is spent on it and a bead that is pulled, or a
   sum that is typed; the end of the line is no limit. The limit for one turn is a field beside it.
5. **Plan use is never a cost here.** It is said as what it would have cost, and that no limit counts it.

## Consequences

- While the money is shown, what waits for the person is not said on the stars; the sky says one thing at a time.
- The page of all projects also has a door to the list of a whole folder of projects (ADR 0189).

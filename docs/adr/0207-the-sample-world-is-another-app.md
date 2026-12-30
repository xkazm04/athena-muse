# 0207 - The sample world is another app beside the person's own

Status: accepted
Date: 2026-12-30

## Context

A page can only be tried when something stands on it. The showcase has five prototype projects, the made-up
lives fill Home, and neither has anything on Agents, Connected apps, Swarms, Setup's folder of old projects or
Twins at work. Both start on a fresh folder each time, so what a person did in one is gone the next day. And
the person who tries it has their own Athena open, on their own data, in a shell that holds real keys.

## Decision

1. `pnpm app:sample` opens the real desktop window on one composed life (`scripts/sample_world.py`). Nothing in
   the app knows of it: it is a filled folder and a daemon that serves it.
2. **To the computer it is another app.** Its identifier is `ai.athena.sample`; its data, its window's profile
   and its two ports are its own. The person's app stays open beside it, and neither can reach the other's data.
3. **Its daemon runs inside three walls** (`scripts/sample_walls.py`), closed before any of Athena's code is
   read: no variable that names a key, a token or an engine; no lookup, connection or message past loopback; no
   program but git and the graphics card's own reader. What was refused is written down, and the test reads it.
   The window resolves no name but this computer's.
4. **It fails closed.** When its daemon ends early the window says so. The shell is told of no checkout, so it
   cannot start the plain daemon, without the walls, in its place.
5. **It is kept.** What the person signs, writes or removes in it is there the next time; `fresh` starts it over.
   A folder the sample did not make, or did not finish, is refused.
6. Rows are written by the daemon's own code. Two things have no door for a past that never ran, the swarms and
   their pieces, and are written through their table's store and checked against the contract in the test.

## Consequences

- A change of a store, a route or a contract that the sample uses breaks `tests/test_sample_world.py` and not
  the person's evening.
- The days are counted from the moment it was filled. A sample left for weeks is weeks old; `fresh` renews it.
- The mail and the notes are the fakes of the twin tests. The sample needs the checkout, and no installed copy
  can open it.

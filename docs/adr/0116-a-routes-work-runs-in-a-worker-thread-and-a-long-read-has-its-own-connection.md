# 0116 - A route's work runs in a worker thread, and a long read has its own connection

Status: accepted
Date: 2026-12-28

## Context

Forty of the daemon's route handlers were `async def` and read the store without ever waiting for anything,
and most others read a little before handing the rest to a thread. All of that ran on the event loop, which
also carries every other request and the events both windows listen to. One answer of the decided cards held it
for 87 ms (6 MB of JSON), and whoever waited for the store's lock on the loop made everyone wait. The export of
500 projects held the one connection for 3.6 s, and nothing could be read or written meanwhile.

## Decision

1. **A handler is a plain `def`.** The server runs those in a worker thread, so the store's reads, the lock and
   the building of the answer are all off the loop. What it needs the loop for, the request's body, it asks for
   with `body_of` (`offloop.py`). `async def` is left to the few that wait on something the loop owns: the event
   stream, a call that ends when its window leaves, a long poll, an upload. A test holds the list.
2. **What a handler reads, changes and writes back is one transaction.** Requests used to be taken one at a
   time by accident; now two may run at once.
3. **A read of seconds has a connection of its own** (`Store.snapshot`): read-only, over the store as it stood
   when it began. The export is the only one. A checkpoint (ADR 0058) asked for
   meanwhile is put off to its end, because SQLite would wait five seconds for the reader with the lock held.

Considered and not done: a pool of read connections for every read. An event may be published inside the
transaction that made it true; a window that hears it reads at once, and on another connection would read the
store from before it. The one lock is what makes that read wait. After ADR 0115 the reads under it take a few
milliseconds, so there is little to win for that.

## Consequences

- Forty worker threads serve the daemon; a turn's stream and her browser's long poll each hold one, as before.
- The page cache grows from SQLite's 2 MB to at most 16 MB.

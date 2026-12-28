# 0125 - A window reads again what an event named, and a burst once

Status: accepted
Date: 2026-12-27

## Context

An event says what changed. The main window answered most of them by reading everything of that sort again:
the whole list of projects, all cards, the ledger, core's memory. With 506 projects a routine that wrote
twenty facts cost the Projects place 5.0 s of main thread and 1.6 MB, and an open project 100 requests and
4 MB (the probe's `busy` part, four times slowed, 2026-12-27). Each answer made every project a new object, so
every row was drawn again for one that had changed. Nine places each held an event stream of their own, and a
browser keeps six connections to an address.

## Decision

1. **An event that names a project reads that project.** `followSpace(id)` asks for one summary (1 ms) and
   puts it in its place. More than three named at once are read as the whole list.
2. **A burst is one read.** `gathered(key)` reads at once for a first event and then once for all that come in
   the next 300 ms, before `joined` sees to it that no two reads of one thing run together. The numbers pages
   watch (`spaceRevs`, `memoryRevs`, `cardsRev`) move the same way, each project's by itself, so nothing that
   happens elsewhere holds back the page on screen.
3. **What says the same stays the same object** (`kept`): a list read again keeps the items that did not
   change, and itself when none did. A place is drawn again when what it shows changed.
4. **What is not on screen waits.** The needs are read again after a need changed, and only when Home or a
   need's page is open; else when one is opened.
5. **One event stream a window.** Everyone who listens is told from it.

The registry's `realtime-events/coalescing-and-batching` and `client-state/invalidation-strategy` say the same:
invalidate by the entity, coalesce with a leading edge, keep identity.

## Consequences

- A second change within 300 ms of a first shows up to 300 ms later than it did.
- A test that counts reads after two events in a row waits for the second.
- `resync` still reads everything, which is what it is for.

# 0049 - Closing a project states what it keeps and stops what it ran

Status: accepted; amended 2026-12-21 by [0060](0060-a-project-admits-work-only-while-it-is-open-and-a-share-holds-its-meaning.md) (decision 1: the cleanup runs again on every close and at startup, so a close cut off before it finished is finished, and a repeated close that stopped something states it; one admission check guards every door that starts work)
Amended: 2026-12-21 by [0058](0058-forget-holds.md): `erase` now says what erasing keeps: what the project's model calls cost, on the costs page under no project, and the ids of its facts without their words
Date: 2026-12-21

## Context

A project can be closed after its delivery ([projects.md](../features/projects.md)). A closed
project starts nothing new, and closing revokes its outside agents and ends every lease on it.

Two things were left: its routines stayed `on` (a tick passed the project by, but the schedule
still read as running), and its twin stayed `live` while its missions were refused. Closing also
answered only the project's summary. The person was not told what the project still holds, for how
long, or what closing stopped.

The vision asks for "a close that revokes the project's access, deletes copies on paired devices
and states what is kept and for how long".

## Decision

1. **Closing stops what the project ran**, once, right after the phase changes
   (`retention.close`):
   - its outside agents are revoked and every lease on it ends (as before);
   - each routine that is `on` is paused; its runs stay;
   - a live twin is paused, with "The project is closed." as its reason.
2. **Closing answers a statement.** `POST /spaces/{id}/phase` answers a `PhaseAnswer`: the
   project's `SpaceSummary` and, on the answer to closing it, `retention`:
   - `kept`: each kind of row it holds (facts, exchanges, deleted memories, conversation messages,
     cards, record revisions, files, drafts, receipts, routine runs, agents' notes, its twin), with
     how many and how long each stays, in plain words. A kind it holds none of is not listed.
     Counted from the store, never estimated.
   - `stopped`: what this close did, in plain words.
   - `elsewhere`: what of it is on paired devices. Nothing: only core's memory replicates.
   - `erase`: erasing removes all of it from this computer at once (as amended by ADR 0058: but for
     the costs of its model calls, under no project, and its facts' ids without their words).
3. **It can be read again.** `GET /spaces/{id}/retention` answers the same statement at any time.
   For a closed project `stopped` says what stands stopped; for an open one it is `[]`.
4. **Nothing is deleted on close.** The rows stay until the person erases the project. Exchanges
   are swept by the retention setting as anywhere ([ADR 0039](0039-memory-the-person-can-correct-and-where-it-came-from.md)).

## Consequences

- The person sees what a closed project still holds before deciding to erase it.
- A desktop that reads the phase answer as a `SpaceSummary` reads it as before: `retention` is one
  more optional key.
- A twin closed with its project stays paused; the project cannot be reopened, so it is never
  resumed there.
- A paired device's app the project used stays wired until erase. It is the device's app, not a
  copy of the project's data, so the statement does not list it.

# 0220 - What she did hangs from her line, and opens into one table

Status: accepted, as a design the owner tries; amended by [0230](0230-home-is-one-thing.md) on 2026-12-31 (the whole talk opens in the same frame)
Date: 2026-12-31

## Context

Every thing Athena does leaves a receipt (ADR 0041), and `GET /receipts` answers them over all projects, but only a drawer
inside one project showed any. The owner asked how all of it could look in Home's view of one thing, without new data.

## Decision

1. **The last three hang from the line under her,** on a thread with a bead for each: when, where, and what. What waits for
   the person stays on their side of the line. While she says something, that hangs there instead.
2. **"Everything I did" opens one table over the page.** Its rows are the days, the newest first. Sorting and sifting are in
   the head of the table and nowhere else; older ones are read on.
3. **In plain words.** The window words the known actions; what the daemon wrote in its own words stays. The same thing in one
   project on one day is one row that says how often.
4. **No new data.** It reads the receipts there are. Whose word it was on (a yes, a twin, a schedule, her own) is the
   receipt's actor.

## Consequences

- A receipt says what was done and not what it led to; a row therefore opens its project, and nothing finer.
- Receipts are read in the order they were written; the window sorts what it has by their time.

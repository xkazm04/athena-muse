# 0206 - One project on several computers of one person: a whole copy on each, and one in charge

Status: accepted; amended by [0233](0233-what-is-asked-is-answered-where-it-is-told.md) on 2026-12-31 (an offer is answered in its notice)
Date: 2026-12-30

## Context

A person with two computers wants the same project on both, first one made from a folder of code. Until now only what
Athena remembers outside projects travelled between them ([ADR 0017](0017-devices-pair-over-a-private-overlay.md)), and
sharing with other people ([ADR 0070](0070-two-copies-say-what-they-have.md)) leaves out what one person needs on both:
memory, the conversation, goals. Its items are known by who wrote them, and here that is one person twice.

## Decision

1. **A whole copy on each, under one id.** Each works alone and catches up when it reaches the other. The code itself
   travels by the person's own git; the folder, sign-ins and a run's branches stay where they are.
2. **Offered on one, taken on the other.** Nothing leaves before the offer, nothing is asked for before the yes. No app,
   tool or paired computer can do either.
3. **Commands are read and agreed on each computer.** The offer shows how runs work there. The yes names what was read; a
   later change on one computer never becomes a command on the other. That runs work without a sandbox never crosses.
4. **Changes are found by comparing, not told.** Each thing has one row: its digest and its version. No writer in Athena
   knows of it, so a new one cannot forget to say so.
5. **The later change stands, and the earlier is kept to read** when neither had seen the other. A version says what it
   has seen and what it took the place of, so clocks decide only between changes made apart.
6. **One computer is in charge** of what nobody asked for by hand: routines and the nights. The person can take over on
   the other one. After a start it waits until it has looked at the others once.
7. **What runs came to is read on both and acted on only where they were made.** A goal another computer works on is not
   started here.

## Turned down

- *One copy that the other computer opens*: nothing works while it is off.
- *An order of all changes, as between people*: every writer would have to file its change, and membership is not needed.
- *Taking over without being asked*: a computer that is only out of reach may still be working.

## What it costs

- Taken over while the other one cannot be reached, both may act until they meet again.
- Whole projects are read to find a change, only after something was written, for a tenth of the time at most.
- Were both computers put back from backups, a version that gave way may be in neither list.
- A project shared with people cannot be on two computers yet, nor the other way round. Pages, reports, twins and the
  project's own kinds stay on each computer.

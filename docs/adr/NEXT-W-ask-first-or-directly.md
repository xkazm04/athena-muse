# NEXT-W - She changes a design directly, or asks first, as the person chooses

Status: accepted
Date: 2026-12-28

## Context

A design in Think lab moved at once by whatever Athena made of the person's words, and her drafts joined it by
themselves. One step takes that back (ADR 0101), but only all of it. Some people want exactly that speed.
Others want to see what would happen to a design they have worked on for weeks before it happens, and to take
two things of three.

## Decision

1. **Two ways, chosen by the person, for each design.** `do` as before, and the way of a new design; `ask` shows
   first. The switch stands at the box where one writes to her. Switching is no step and applies nothing. Only
   the route for it changes it: no word of a model, a page or the person's own text does.
2. **What the person does themselves is the same in both.** A change by hand, an option picked, a draft kept, an
   idea taken: they have decided it already. Only what a model made of words, and what she adds herself, waits.
3. **What waits is one offer of parts.** A part is the smallest thing one can say yes or no to on its own: a new
   point with its own ties, or one point that changes. What needs something another part brings names it, is taken
   with it and left with it.
4. **What a part promises is what it does.** `changed` is worked out by the door that would make the change, on a
   copy of the design, and again after every round. A part that no longer fits, or would change what is newer
   than itself, leaves, and the round says which.
5. **An answer is a round.** What was taken and left at once is one step, and one step back brings the parts
   again. What was left is remembered in a line each (the newest 40) and told to her: not again unless they ask.
6. **One offer at a time.** New words that change something take the place of what waits; she is told that it was
   open. While an offer waits in `ask` she drafts nothing more; questions and ideas still come.

## Rejected

- **One behaviour for everybody.** At once is too much for some, and asking each time is too slow for others.
- **"Are you sure?" before every change.** It asks without showing what would happen, and teaches to press yes.
- **A preview of its own**, a second design to look at and then accept. It is all or nothing, it grows old while
  the person goes on, and it needs a second canvas to understand.

## Consequences

- `ChangeWay`, `way`, `offer`, `parts`, `needs`, `take` and `leave` are no words of the lab alone; a project's pages
  can carry the same. What makes parts out of changes (`lab/offers.py`) knows points and areas and is the lab's.
- A question answered in the person's own words waits with the offer that came of it. When nothing of the offer is
  taken, the question is asked again.

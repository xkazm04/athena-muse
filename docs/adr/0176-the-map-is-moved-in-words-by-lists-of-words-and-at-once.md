# 0176 - The map is moved in words, by lists of words and at once

Status: accepted
Date: 2026-12-28

## Context

In Think lab a design is a map one moves by hand. Someone who talks about it wants to say where to look. What is written in
the question box goes to Athena's reading of it: one model call, seconds of waiting, and a reading that may change the
design. ADR 0069 and ADR 0096 say that heard words go into the box and are not sent.

## Decision

1. **A wish to look is found by code**, with lists of words in English and Arabic (`lumen/lab/mind/wish.ts`): nearer and
   further, the whole map, back, the three depths, show, open or read a name, close, what waits, undo. No model, no wait.
2. **Only a whole sentence is a wish.** A sentence that also holds a thought, a name that is not in the design, a name
   without a word of looking, and anything in doubt go to Athena whole, as before.
3. **Names are the design's own.** A whole name comes before a part of one, an area before a decision, a decision before an
   idea. Those that fit equally are all shown, and she asks which.
4. **Nothing in it changes the design, except `undo`**, which takes the same step as the button and says what it took back.
5. **Heard, a wish is done at once** and does not stand in the box, `undo` too: it says what it took back, and Redo stands
   beside it. Heard after words that stand in the box already, it belongs to them.
6. **In the lab other heard words go by themselves while her voice is on**, two seconds after they stand in the box. Escape,
   any typing, or a press on the box keeps them there; talking on waits for the rest. While her voice is off they wait to be
   sent. This changes ADR 0096 for the lab alone: everywhere else heard words wait, and nothing is ever signed by talking.
   With "Ask me first" what they would change is still only offered.
7. **A mistake costs one click.** Where a name was understood, the line that says what is shown offers the same words to
   Athena.

## How well it understands

Measured on sentences written before the grammar had seen them, run once and counted before anything was mended. Of 50 by
another writer: 15 of 25 wishes understood, none of 25 thoughts taken for a wish. After that was mended, of 40 new wishes:
**20 of 40**. The 20 missed went to Athena whole, but for one that asked which of three was meant. The plain ones among them
were taken in afterwards, so that list says nothing about the grammar as it is now. Someone who talks freely should expect
about every second wish to take the slow way. No thought in any of the lists is taken for a wish.

## Consequences

- An order for the design that is also the name of a decision ("Show the lamps") is shown first. The line's button sends it on.
- Two wishes in one sentence, a mistyped name and a name described in other words are not understood and go to her.
- The lists are kept by hand, and another language needs its own.

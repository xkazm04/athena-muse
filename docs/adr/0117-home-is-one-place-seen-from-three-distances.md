# 0117 - Home is one place seen from three distances

Status: accepted; amended by [0214](0214-home-is-two-pages-and-the-bar-lists-by-name.md) on 2026-12-31 (its kinds two and three, and the pictures) and by [0230](0230-home-is-one-thing.md) (one kind, no switch)
Date: 2026-12-27

## Context

Home was a page of panels like any other: six projects, a number of what waits, four doors. It did not say what had
happened, what comes, or how anything stands. The owner said on 27 December 2026 that Home has no design yet, that it is
the place to start, and asked for three variations in the app's own code to compare.

Three pages with three looks would only ask which one is prettier. A person comes home with one of three questions: what
needs me, what about today, and where does everything stand. An answer to one of them is a bad answer to the others.

## Decision

1. **The three variations are three distances from her, and each answers one question.** *One thing*: as near as in the
   first meeting, one thing at a time that needs the person. *Today*: she stands in the middle of the day, which is a dial
   around her. *Everything*: she is small on the horizon, and before her lies a landscape in which every project is a chain
   of hills.
2. **It is one place.** The line of the first meeting lies across all three; above it is what is hers, below it what is the
   person's, cool and amber. Going from one to the other moves the camera and nothing else, and she never leaves her seat.
3. **What looks like information is information.** The place of a dot is an hour, the height of a hill is how much was done
   on a day, a bead is one thing that waits. What cannot be told is left out, never made up; how much was left out is said.
4. **All of them stand side by side behind a switch,** with the page of panels as a fourth. It
   stands in the middle of the bar; the keys 1 to 4 do the same, and the wheel goes nearer and further. *Today* is the one
   that opens until another is chosen. The choice is kept on this computer.
5. **New is what they have not been told.** Their last moment here is kept on this computer. A hand or a key on any page
   moves it on, half an hour without one means they are away, and it stays where it is until Home has shown what came
   since. A place they have been in on this visit has nothing new until something comes after that.
6. **It is quiet.** She does not speak first at home, nothing opens by itself, and nothing on the page moves without end.
7. **A question can be answered here, by its own answers. What signs is opened and read first;** nothing is signed at home.
   What is typed at home reaches her in the one conversation, as [0119](0119-outside-any-project-she-is-the-same-athena-and-says-what-each-exchange-is-about.md) decided; it was a need until then.
8. **The frame steps back.** The rail of projects, the blueprint chip, the choice where replies stand and the card for a
   signature are not shown at home: what they would say is on the page. Every other place is in the Pages menu, the same
   from everywhere.

## Consequences

- Decided by the owner on 28 December 2026: all four stay in the code, the panels too for now. Each is to be developed on
  its own, its features thought through again and its design adjusted.
- Should one be dropped later, it leaves with its own files: *One thing* with `Near.tsx`, `emblems.ts` and `near.css`, *Today*
  with `Today.tsx`, `dial.ts` and `today.css`, *Everything* with `Far.tsx`, `ridge.ts`, `land.ts` and `far.css`.
- The panels were the only way to every project, her book, memory and the chores. The Pages menu has them now.
- A build-up that was broken off is not told at home. It stands on the page with every project.
- Rejected: three separate designs (the choice would be about taste, not about the question); one page with all of it (it
  would be the overcrowded page the owner has turned down before); a greeting written by a model (every visit would wait
  for it and cost something, and it could be wrong).

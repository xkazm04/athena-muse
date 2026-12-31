# 0228 - Athena's page is led into by one line, and each part has the page

Status: variants are being tried
Date: 2026-12-31

## Context

Her page (ADR 0197, §3) was her portrait with four names on lines from her face, each with a sentence of now. The
owner asked for illustrations in their place, and for three ways to show each of the four parts: a list of days and
a list of facts do not hold two years, and they leave most of the page unused. Going into detail is what the talk
with her is for.

## Decision

1. **One line leads into the four parts, and it is the line she stands on.** She is as large here as on Home, and says
   one sentence. First, four pictures as large as the page led in (a range, a garden, a head, two threads), and she
   stood in the corner. The owner turned them down on 2026-12-31: the page had lost quality, with four illustrations in
   four boxes and nobody at home. Her portrait and her line are the ground again, and three ways of the line are being
   tried (`places/athena/lines/registry.ts`), each drawn from what there is:
   - **It draws**: without being lifted, the line becomes a sun with a ray for each of the last eleven days, a tree with
     a bough for each project, a head with curls for what she knows, and a bow tied once more for each thing agreed on.
   - **It parts**: under her it is a cord of four strands. They come apart, and on each stand a name, a sentence of now
     and a light for each day, project, fact or agreement.
   - **It is written**: four words stand in it, in the letters of the first meeting. One that is meant rises, and the
     others give way.
   What is pointed at, by hand or by keyboard, is lit, she looks there, and her sentence becomes the one of that part.
   Hers is in her colour, the person's in theirs. The line is on one canvas that draws only while something moves.
2. **She stands on that line on this page, and in her corner in each part**, by the question box, as on the pages beside
   this one.
3. **One part is one page**: its name, the way to the other three, and panels as large as the page.
4. **Each part has a row of ways to be shown** in `places/athena/tries/registry.ts`, and all read and change the same
   things. Where the app is developed, tabs choose between them, and between the three lines; a build shows the first of each row.
   - *The days*: **the year** (twelve months side by side, a day as light as its work, the open day beside them),
     **the range** (time along the page, each project a ridge in it;
     where there is no room for all, the fullest and one for the others), **the table** (sorted, sieved and searched in
     its own head, a day opens under its row).
   - *The two of us*: **the desk** (how she writes is a shape to pull at its four corners, what was agreed on beside
     it), **the paper** (an agreement on two pages with numbered lines, each changed where it stands), **the thread**
     (two threads that meet, and what was agreed on hangs on them at its date).
   - *What she keeps for the projects* and *what she knows of the person* are each shown in three ways too: for the
     projects **a mosaic**, **one table** and **threads** through time; for the person **the words** that come back,
     **one table** and **circles** by who finds a thing. They differ in what they put first (how much, which one, when;
     about what, which one, for whom), not in what can be done: finding, correcting, holding, moving, forgetting,
     bringing back and taking a thing into the talk is one shared code. The lists of before stand last in both rows, to
     compare with. An open project goes by its address in all of them.
   - These read the existing `GET /spaces/core/memory?everywhere=true`, page after page, at most 4,000 facts, so no
     route was added. The subjects are counted in the window from words that recur, without a model.
5. **A thing on the page can be sent to the question box**: a day, a project, an agreement, a rule. Words are looked
   for in the page, what they mean is asked of her.

## Consequences

- The river of days, and the wheel that moved it, are gone. The addresses are as they were.
- The days are read back as far as the way that is shown needs: this year at once, older ones when they are gone to.
- Once the owner has chosen, the ways that were not are removed with their strings and the tabs, and this record says
  which one it became.
- What she let go is still shown for one project at a time, because the daemon has no list of it over all projects.
- The pictures are removed with their strings; the hills and the threads that two of the parts use are in `tries/draw.ts`.
- Not tried: a person's own two years. A made life of 275 days over two and a half years was.

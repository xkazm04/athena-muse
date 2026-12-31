# 0228 - Athena's page is led into by pictures

Status: variants are being tried
Date: 2026-12-31

## Context

Her page (ADR 0197, §3) was her portrait with four names on lines from her face, each with a sentence of now. The
owner asked for illustrations in their place, and for three ways to show each of the four parts: a list of days and
a list of facts do not hold two years, and they leave most of the page unused. Going into detail is what the talk
with her is for.

## Decision

1. **Four pictures are the way in, over the whole page.** Her days are a range of months under her sky, what she
   keeps for the projects a garden, what she knows of the person a head full of lights, the two of them two threads
   that are one. They are drawn in code from what she has: a hill is what she did, a light is a page she wrote or a
   thing she keeps. Each has its name and at most one line of words. They are of different sizes and shapes and take
   their colours from the light that is chosen.
2. **She stands in her corner here too**, by the question box, as on the pages beside this one.
3. **One part is one page**: its name, the way to the other three, and panels as large as the page.
4. **Each part has a row of ways to be shown** in `places/athena/tries/registry.ts`, and all read and change the same
   things. Where the app is developed, tabs choose between them; a build shows the first of each row.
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
- Not tried: a person's own two years. A made life of 275 days over two and a half years was.

# 0179 - A page is shown as soon as it opens, and mended behind it

Status: accepted
Date: 2026-12-28

## Context

A person has signed what a project stands on. In the study for [0178](0178-an-overview-holds-the-life-of-a-project.md) a page then took a quarter of an hour: scene 325 s, page 274 s,
trial 157 s, mending 347 s, one after the other. Meanwhile the plain view stands and the first records come in within seconds. The person may work there, close the window or
the app, or press Stop.

## Decision

1. **The signature begins it.** Nobody has to ask for the page. The first records are waited for, at most 90 s; the scene is drawn beside the page and never waited for.
2. **The first draft is shown when it opens**: nothing thrown, every place comes up, the signed figures right. What takes longer (looking it over, using every button) goes on
   behind it, and one line says so. What was not tried is never called checked.
3. **A mend has to be better.** Fewer checks fail, or as many with less in them; one that failed and was not tried again still counts. Otherwise the mend is thrown away. At most
   `page_mends` of them.
4. **Only the window puts a page in place of another**, when nobody types, nothing is open and nothing waits; until then it offers it. A mended page is a line of what was done, and its
   Undo brings back the one before. After the person went back, or chose another one, nothing of the run takes its place.
5. **The run is kept after each step** (`page_runs`) and has no thread while the window tries a page. A window that went away, a Stop or a restart loses at most the step it fell in, and no
   step that ended is asked for again.
6. **A page written anew over one that is there** is gone through first and offered then: the person has a page that works.
7. **The minutes left come from what the steps took**: here, or as measured on one page until there is something from here. When a step takes much longer than that, no number is said.
8. **What is due is said by code, on every page** (added after three invented people were walked through two weeks). Today, tomorrow and what was missed stand in the corner
   of the window, from the records and their rhythms (`pages/near.py`), whatever the page itself puts first. What she only drafted is never called due, and a weekly turn that nobody
   ever ticks off stands on its own days alone.

## Rejected

- **Showing the page only when it is mended:** six to eight minutes more of the plain view, for faults that seldom stop anybody.
- **The daemon puts the page in place:** it cannot know that somebody is in the middle of a word.
- **Running on a hidden window of the daemon's own:** a second frame with its own walls to keep, for the time in which nobody looks anyway.
- **Leaving what is due to the page she writes:** on the eve of a bill of 3,480 its first look showed a visit in three weeks. A sentence in the instructions helps new pages only.
- **Asking the model each morning what matters:** a wait and a cost every day for what the records already say.

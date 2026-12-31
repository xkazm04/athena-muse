# 0227 - Everything told by itself goes through one place

Status: accepted; amended by [0231](0231-what-is-asked-is-answered-where-it-is-told.md) on 2026-12-31 (point 5: a notice may carry its answer)
Date: 2026-12-31

## Context

Each feature that had something to tell drew it itself. In the top corner alone there were five of them: a device that asks
to be let in, a project another computer offers, two chips in the bar about a newer Athena, and over a project's page a word
that unfolded by itself, one for the work on the page and one for what is due. They could stand on top of each other and
over an open dropdown of the bar, each had its own time, its own way to go and its own cross. What a plan or a schedule had
to say was a system notification only, and once gone nobody could read it again.

## Decision

1. **One store** (`lumen/notices/store.ts`). A feature tells a notice: a stable `id` (a repeat takes the place of the one
   before), what this telling is `about` (the same changes its words, another comes again), its kind, how pressing it is,
   its words, at most two ways on, how long it lasts, and what to do when it goes. `useNotice` tells it for as long as
   something is so.
2. **One stack** (`Notices.tsx`), at the top of the page at its end: at most three, what stays before what passes, then the
   newest, and "2 more" for the rest. One that passes waits in the bar after 12 seconds, which stand still under the pointer,
   the keyboard and in a window nobody sees.
3. **One place in the bar** (`Waits.tsx`): a bell, how many wait, and under it all of them, with Dismiss and Dismiss all. What
   needs an answer can be put aside and not away: it goes when it is answered.
4. **It lies over nothing that was opened.** Beside an open dropdown the stack steps aside; without room for both, and while
   something is signed, it waits.
5. **A notice carries no yes.** "Look at it" opens the card of a device or an offered project, over the page; Approve is only
   there and wakes 1.5 seconds after the card came, as before. What waits for a signature opens the trusted frame.
6. **It takes no focus.** Each is read out once, politely. Tab reaches the stack after the bar, Escape puts the one with the
   focus aside, and the focus goes back to where it came from.

### What moved

| What | Before | How pressing |
|---|---|---|
| A device asks to be let in | card in the corner, on every page and in the first meeting | stays |
| Another computer offers a project | the same card, after the devices | stays |
| The background service is away, or renews itself | line above the question box | stays, goes by itself |
| A newer Athena is out | chip in the bar | passes |
| A newer Athena is ready to start; she renewed herself | chip in the bar | passes; the second is over after 20 seconds |
| Athena writes a project's page, the page is ready, changed, stopped or failed (over a page) | word in the corner that unfolded | passes, once for each |
| Something is due (over a page) | word in the corner that unfolded | passes, once a day |
| A plan or a budget has something to say | system notification only | passes |
| A schedule found something | system notification while away | passes; not on that project's own pages |
| The paper of a new project waits for the signature | system notification while away | passes; not on that paper |
| Cards that wait for a signature | the dock only | in the bar's list only |

### What stays as it is

| What | Why |
|---|---|
| Dropdowns of the bar, the files' panel, "Due" once pressed, sent reports, Versions, Find, the lab's tips | the person opened it |
| The trusted signing frame, and "Hold to sign" everywhere | consent has one place of its own |
| What other models say about a question (consult) | it stands beside the question it was asked about |
| Her replies, and what was done last on a page with its Undo | the answer to what the person said or pressed, where they did it |
| A page's own line about something it could not do | the page's own frame says it, about a press on that page |
| The question when the window is closed while something runs | it has to be answered before the window can close |
| The frame shown while a file is dragged | it is there as long as the hand is |
| The line above a project's plain view; "since you last looked" | part of the page, over nothing |
| A line she says first during the day | the conversation on Home has it |
| Twin slips | working forms inside the twin's page; nothing of them comes up by itself |
| System notifications | for whoever is away from the window; with the window in front the stack tells it |

## Consequences

- A new feature adds no popup: it calls `tell` or `useNotice`.
- The answer to a device takes one press more than before.
- A plan's word is no system notification any more while the window is in front.
- Notices of events live as long as the window. After it is opened again the project's own rows say what was found.

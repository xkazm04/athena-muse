# 0177 - The frame draws what is the same around every page

Status: accepted
Date: 2026-12-28

## Context

A page of hers ([0170](0170-a-page-runs-in-a-closed-frame.md)) with levels ([0171](0171-a-page-has-levels-and-a-check-that-did-not-look-has-not-passed.md))
still had to bring its own line of places, its writing line, a view of every kind of record, and its scene. Written anew in each page
these are long, differ from page to page without a reason, and go wrong where nobody looks.

## Decision

1. **Places are peers.** `athena.views(all, names, { places, foot })`: the frame draws the line of places over every view. From one place to
   another nothing is opened: no way back is laid down, and the keyboard stays on the line. Escape goes to the overview.
2. **Every record has a plain view**, opened with `data-opens="record:<kind>:<key>"`: what it holds, what it names, what names it, as far as the
   page's promise lets it read. A page may give a better one (`views.record`) and answers null for the rest.
3. **What is typed into the writing line belongs to the frame** (`athena.notes`), to no view: it is still there in another place. It is written
   as one act with an Undo.
4. **A drawing is a file of its own beside the page** (`athena.scene`), and the pen is the frame's. Each drawing comes in a script of its own whose
   hash the policy names: one that cannot be read, or fails while it draws, takes nothing else with it. Before the page's own code runs, the
   way in for drawings is gone. A drawing never names a colour, so night and day are one drawing. Where there is none stands the project's
   name over a line of light.
5. **A list says its own sentence**, `athena.shown(key).in_words`, from its `states`. A count that is only a list's length needs no figure.
6. **What leans on something nobody has told is not known, never 0.** A figure whose condition is held against an empty value has no value and
   says which one is missing; a list is empty and says it in the sentence for `unknown`. "0 weeks over your limit" was a false nought.

## Consequences

- A page without places, notes and a scene stands exactly as before.
- The classes of the shell are fixed names (`p-top`, `p-main`, `p-foot`, `#p-quick`), in `@layer look`; `--appbar`, `--dock`, `--pad` set the room.
- The project's name, Find and day or night are the window's own and are not drawn in the page.

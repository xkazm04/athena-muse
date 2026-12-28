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
7. **A page's plain rules end at what the frame draws.** `input { ... }` of a page once made a box of the writing line. The shell stays in
   `@layer look`, and one rule below the layers sets every property of the frame's own elements back to it (`all: revert-layer`), with more
   weight than a rule of a page that names its elements. A page changes them by variables alone.
8. **What is new since the last visit is read out of the records** (`athena.since`), from the day and the place of the last change the person
   had seen. A visit ends when the page was not opened for four hours. It tells only of fields the page may read.
9. **Her words about a card, a month or a fact are kept beside the page, with what they rest on and what that was when they were written**
   (`athena.says`, `PageLine.held`). Where one of it differs today, by field, the words are gone, and they are back when it is back.
10. **`athena.after(changes)`** lays an act over the records and works out the same signed rules. Nothing is written, so it needs no press.
11. **Somebody who must not know is a part of the promise** (`kept_from`), out of the talk and never guessed. The line stands above whatever
    leaves the page and on that person's own record. A message to them is refused by the window, by the name; a page that addresses the key of
    their record is given the name. Names are compared and nothing is guessed out of a text. A check finds them on a list picked by the state
    every new record begins with.
12. **Find is the window's** (`Find.tsx`), looked up in the service. A record the page is not given is found too and says that it does not open there.
13. **Every version keeps its `kind`**, today always `picture`.
14. **A version keeps all that goes with it**: code, promise, drawings, the look whose sheet it wears (`pages/looks/<look>/look.css`, laid in
    between the frame's sheet and the page's own style) and her words with `held`. The next one takes over what it is not given anew. An older
    one comes back as the next number, as it was.
15. **One press is one line, and its Undo takes all of it back**, with what she carried on from it. Refused, with that line's words, where a
    later line touched the same record, the set or the page. The service holds a press against the promise once more and hands back only the
    fields the page may read. A press after which everything stands as before is no line.
16. **A page that was not tried has not passed.** It comes into use after both rounds of checks, all of them `yes`.
17. **The window takes the page's word for one thing: that a hand pressed on it.** It is not told of a mouse over a page of another process, and
    without that word the first press after opening lost the keyboard. The word comes from the bridge, which her code cannot reach.
18. **Words that could not be kept are typed again.** When the service is away or refuses, the window says so and the page puts what was
    given back into the writing line or the form it came from. A person who said no to a change gets the record as it was.

## Consequences

- A page without places, notes and a scene stands exactly as before.
- The classes of the shell are fixed names (`p-top`, `p-main`, `p-foot`, `#p-quick`), in `@layer look`; `--appbar`, `--dock`, `--pad` set the room.
- The check for typed words goes back to the view it typed in. It used to look for the field on the next view, took the frame's empty
  writing line for it, and said that typed words were lost when they were not.
- The project's name, Find and day or night are the window's own and are not drawn in the page.

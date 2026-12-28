# 0171 - A page has levels, and a check that did not look has not passed

Status: accepted
Date: 2026-12-28

## Context

A page of hers ([0170](0170-a-page-runs-in-a-closed-frame.md)) is drawn in levels ([0160](0160-a-page-is-walked-drawn-in-levels-and-looked-at.md)):
something is pressed, opens over the whole page, and Escape goes back. In the study every page did that itself or on a frame that was
not the product's. What a model writes about the keyboard, the way back and half-typed words is wrong more often than not, and each
time in another way.

The checks of a page were tried by a reader who planted faults without having seen them. They missed whole sorts of faults,
and raised three alarms on pages that were all right. On a busy computer a check that got no answer said nothing, and that read as "all right".

## Decision

1. **The frame does the levels, the page only names them.** `athena.views`, `athena.papers`, `data-opens`, `data-takes`. The way back, Escape,
   the focus, what was scrolled, what was typed and not given, the movement and the name a screen reader says are the bridge's.
2. **Typed words are never lost to a drawing.** They are kept per view under a name that holds while rows around them change. Where the
   same field was changed elsewhere, both are shown. What comes from outside while somebody types waits until the field is left.
3. **The keyboard always has a place.** What was pressed and went with its row gives its place to what stands there now. This was first a
   check; every one of the reader's three clean pages failed it, so the frame does it for all pages. The check stays for a page that
   drops the keyboard itself.
4. **A paper is shown whole on the page, and again in the window's own words before it leaves.** The window reads a drawn sheet as words
   and never puts its HTML into itself. "Print" keeps the sheet as a file; the app has no printing of its own yet.
5. **The look stands in `@layer look`**, so a page's own style wins however short its selector is.
6. **One set of names.** A test holds `CALLS.md` and the bridge against each other in both directions.
7. **A check that did not get to look is `not_tried`**, never `yes`: no answer in time, no ticket, a control not found again, a look that broke
   off. The page is blamed for silence only when it also stopped saying that it lives (it says so twice a second). Whoever decides about
   a page from `PageFinding` must treat `not_tried` as not passed.
8. **What the checks look for is what can be told without taste**: added are a control the keyboard cannot reach, something unseen over a
   control, words out of their box (with long names among 300 records), a number that is no figure, a day beside the record's own, Arabic
   laid from the left, one press that adds a record twice, a press that does nothing, the keyboard's place, a cover that does not close
   both by Escape and by something on it, and typed words lost to another press. No measure of words, height or number of buttons.
9. **The three false alarms stand among the pages that must stay silent.** A record called like a phrase of the page is an alarm only when
   the code compares with the name, or when the name stands on a page without records. Overlaps are not judged on a page turned round for the trial,
   which nobody is ever shown. Small type stays a fault: words under 15 px, marks under 13. Captions of 12 px are
   therefore found on the reader's pages, on purpose; what is silent are marks of 13 px beside words of 15.

## For a reader, not for these checks

- **Written to the wrong record.** A program sees that a press wrote something and that Undo takes it back. Which record was meant, only somebody knows
  who reads the row.
- **A sentence that contradicts the data.** The checks compare names, days, lists and figures. What a sentence claims with them they do not understand.

## What the checks find of planted faults

A reader planted 30 faults in three clean pages before these checks were written. **The checks name 15 of the 30**; the trial's named 7.
Counted is only a check whose sentence says the planted fault: in three more pages something else was reported beside it, and in one the
fault was hidden, because the clean page has small type too. Afterwards four kinds were read and given a check each: a new thing written twice
after its fields were filled, words lost to a choice beside them or to a press that was refused, a choice that only dragging reaches, a number
typed beside the name of a signed figure. **These are no longer a measure**: the faults were known when the checks were written. The next number has to come from new pages.

Tried and left out: a list that 300 records push out of the window. It said the same of the page without the fault.

## Consequences

- **The use check takes the time the page needs, up to 120 seconds.** One try cost about half a second, and nearly all of it was a fresh copy of
  the page. A copy is used again where the page says that nothing was written and that it looks as before; if not, it is a fresh one.
- **A draft has a dotted line in a cool colour under the very words that were drafted** (`--warn` means only "this waits for you"), no box around its record: after a press no outline stays. The words are
  lit (`::highlight(athena-draft)`), so the page's own elements stay as she made them. Where the words cannot be found, the first words of the row
  carry the line. `unmarked` counts it only when the line is really drawn.
- **No test rests on seconds.** Under load the same page needs three times as long; the time is measured apart (`ATHENA_TIMED=1`).

- In the running app, by keyboard alone (`node scripts/frame.mjs levels`): three pieces, 1440x900 and 1280x720, night and day, one in Arabic.
  Nothing was refused and nothing thrown. The walk found three faults no other test had: a table row without a name for a screen reader, no place for the keyboard
  after a card of the window's closed, and a change from outside that stayed unseen after a field was given.
- Known: a dead press beside an empty field is not reported, since there is nothing to give yet. `bare` knows every number of the records, so
  a wrong number that happens to equal one of them passes.
- Not tried: a real screen reader (only what the browser tells one), macOS, Linux, a touch screen.
- Rejected: counting every unanswered question as a fault of the page. A slow computer would then have pages mended that are all right.

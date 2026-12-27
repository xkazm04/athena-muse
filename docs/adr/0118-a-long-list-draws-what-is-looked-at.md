# 0118 - A long list draws what is looked at

Status: accepted
Date: 2026-12-28

## Context

Home drew every need into its panel and hid the ones that did not fit, and Projects drew a panel for every
project. With 3,000 needs Home stood after 8.4 s with 10.8 s of blocked main thread, and with 506 projects a
letter typed into the find box took 1.7 s (the probe, four times slowed, 2026-12-27). The time went into
rows nobody saw.

## Decision

1. **A panel's list is given a first part.** `Fit` draws 32 items and twice as many while all of them fit,
   and counts the rest. A screen holds fewer than 32 rows, so what is seen is the same as before.
2. **A page's list grows as it is scrolled.** `useDrawn` draws 24 items and the next 24 when the end of what is
   drawn comes within 600 px of the screen. Its foot is a real button that says how many are left, so the
   keyboard and a screen reader reach the rest as well.
3. **What stood after a long list stands before it.** With more than 24 open projects, core memory and the
   closed ones come before the projects: a page that grows has no end to put them at.
4. **A list that is not drawn whole can be searched whole.** Projects and, with more than 12, the needs have a
   box that looks through all of them. The box keeps up with the hands; what matches follows.

A virtual list, which takes rows out again as they leave the screen, was not taken: panels have their own
heights, focus and layers, and after a full scroll through 500 projects each stands still.

The registry's `ui-surfaces/table` and `async-ui-states` ask for the same: bound what is rendered, say how much is
not shown.

## Consequences

- The browser's own find on the page sees only what is drawn; the box is for that.
- A list that stands in a panel goes through `Fit`, one that stands on the page or a layer through `useDrawn`.

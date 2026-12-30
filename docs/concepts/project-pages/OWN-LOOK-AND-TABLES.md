# A look of its own, and one table for every page

In work since 30 December 2026. This page says what stands in `main`, what does not yet, and which files
somebody who works elsewhere at the same time should leave alone. The page of the feature,
[a page of her own](../../features/page-of-her-own.md), follows when the work is finished.

## A look of its own

A project's page may wear its own colours, faces, corners and size instead of the window's. Kept are a few
choices for day and night (`PageTheme`); every name a page's code knows is worked out of them
(`src/athena/pages/theme.py`). Words that could not be read are moved until they stand 4.5 to 1. The look
belongs to a version of the page, so Undo brings the one before back.

| Part | State |
|---|---|
| Choices, arithmetic, faces, store, Undo | in `main`, tested |
| Athena chooses a look while she writes the page (`THEME.md`), and changes it by words such as "warmer" | in `main` as far as it goes, tested on the scripted engine; **not yet tried on a real model** |
| The switch `page_own_look`, on by default | in `main`. Off, every page wears the window's colours |
| The trial of a page measures the contrast of its words | in `main` as far as it goes, **unfinished** |
| A first real page with a look of its own | not here yet |

Not part of a look: layout. A second layout beside `looks/scene` is a step of its own.

## Tables: a rule for every page

Every table of records sorts, filters and turns its pages **inside the table**. Nothing of the kind stands
above it. A page draws no table of its own for records; it calls `athena.table`, which is **being built and
not in `main` yet** (`frame/table.js`).

1. A press on a column's name sorts by it, the second press turns it, the third gives the table its own
   order back. What is not known stands last both ways; equal rows keep the table's order, then the key.
2. A small mark beside the name opens a filter that fits the column: values to tick with their numbers,
   "contains", or from and to. The heading says what holds, with a cross to take it off.
3. As many rows as fit the window, 6 to 25; the rest on further pages. The foot says "13 to 24 of 117".
   Sorting or filtering goes back to the first page.
4. Counts, sums, "choose all", print and export are of all rows that match, not of the page seen.
5. The table stays as it was left when a row was opened and closed again, and through a redraw.
6. Nothing matches: one line with "Show all"; headings and filters stay.
7. Sums and statements whose order is their meaning are no tables of records and are left alone.
8. All of it by keyboard, in Arabic, by day and night, and on a phone.

## In use on another computer

Until this page says otherwise, changes to these will collide:

- `src/athena/pages/`: all of it, `frame/`, `CALLS.md`, `SAY.md` and `DESIGNING.md` included
- `apps/desktop/src/lumen/pages/`
- `scripts/frame.mjs`, `scripts/frame_fixture.py`, `scripts/frame_stage.mjs`, `tests/pages/`, `tests/test_pages_*`

Everything else is free: Home, the pages beside it, conversation, people, swarms, settings, packaging.

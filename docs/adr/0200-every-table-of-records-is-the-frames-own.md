# 0200 - Every table of records is the frame's own

Status: accepted
Date: 2026-12-30

## Context

A page had no table to call, so each drew its own: filters stood above it, long lists ran past the window, and
sorting was forgotten. The owner sets the rule that sorting, filtering and pages always belong inside the
table.

## Decision

- `athena.table` (`pages/frame/table.js`) is the one table of records. A press on a heading sorts, a mark beside
  it narrows, the heading says to what. As many rows as the window holds, 6 to 25, the rest on further pages.
- Counts, sums, ticks and papers are of all rows that match, and say so.
- The frame keeps its state by the table's name while the page is open; looking at a table writes nothing.
- The order is total: not known last both ways, then the table's own order, then the record's key.
- A sum or a statement, whose order is its meaning, stays a plain table.
- `DESIGNING.md` tells her so. A page's code writes no search, filter or sorting above a table.

## Consequences

- A page is about 52 KB larger (16 KB packed).
- Six rows are kept even where a very small window then has to scroll for the foot.

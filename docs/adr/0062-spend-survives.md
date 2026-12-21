# 0062 - Spend survives: every call that reached the provider is on the ledger

Status: accepted; amends [0043](0043-spend-limits-are-checked-before-the-call.md)
Date: 2026-12-21

## Context

[ADR 0043](0043-spend-limits-are-checked-before-the-call.md) checks each model call against a
project's limits before it is made. Two council reviews of the overnight backend (21 Dec) found that
what it counts against those limits does not hold up.

- **The month was read by scanning the whole ledger.** `spent()` matched `substr(ts, 1, 7) = ?` on a
  table with no index, before every metered call. Measured at 300,000 rows over 50 projects (in
  memory, the median of 50 calls): 13.0 ms a call, and `EXPLAIN QUERY PLAN` said `SCAN ledger`.

## Decision

1. **A month is a range of stamps, served by an index.** `ledger(space_id, ts)` is indexed
   (`ledger_space`), and a month's spend is `space_id = ? AND ts >= first day AND ts < next month's
   first day` (`spend.month_range`). Ledger stamps are UTC ISO 8601 to the second, so they compare as
   text in time order. The month stays the calendar month in UTC: the last second of a month counts
   in that month, and the first second of the next month counts in the next, across a year too.
   - Measured on the same 300,000 rows: 0.12 ms a call (200 calls), and the plan reads
     `SEARCH ledger USING INDEX ledger_space (space_id=? AND ts>? AND ts<?)`.
   - The index serves the ledger's other per-project reads too: the costs page filtered by project,
     and a twin's week.

## Consequences

- The check before each call no longer grows with the ledger.

# 0061 - What the daemon computes reads every record, and the project list costs the same at any size

Status: accepted
Date: 2026-12-21

## Context

Two reviews of the overnight backend (the council plan of 21 Dec, track R) found that what the daemon
computes over a project's records and receipts could be wrong, and that the project list cost more with
every project:

- Pending, the report's figures and forgetting a source read records through the list the wire answers,
  which stops at `RECORDS_PAGE_MAX` (500). With 501 overdue requests, pending counted 500. Forgetting a
  source judged a report part on its newest 500 records only, so a part that still read one older
  record from someone else was dropped with the source.
- Times were put in order as text. A reading at `10:00+02:00` (08:00 UTC) was taken as later than one
  at `09:30Z`, so the report's last reading, its series and its conversations, and pending's overdue
  items, came in the wrong order.
- A record kept any time Python could parse. `9999-12-31` was accepted as a due date, and the overdue
  arithmetic (a date alone is due by the end of its day) overflowed: `GET /spaces` failed for every
  project as long as that record stood.

## Decision

1. **What the daemon computes reads every key.** `Records.every` answers the latest revision of every
   key, however many; `Records.latest` keeps its page and is what the wire answers. Pending
   (`pending.gather`), the report's figures (`report.compute.matching`, so every block kind) and
   forgetting a source (`report.forget`, through `matching`) read `every`. The 500 limit on the wire is
   unchanged. It is never raised to hide a wrong total.
2. **Times are instants, inside the range the code computes in.** `records.kinds.instant` reads a time
   as the instant it names, in UTC (no zone is UTC, a date alone is the start of its day). Every
   comparison of a record's times goes through it: the report's readings, series and conversations
   (`report.compute`), pending's order within a kind (a request or a promise by its due time), and the
   stale-evidence check (ADR 0042). A record's time is kept only from 0001-01-02 to 9999-12-30 in UTC
   (`EARLIEST`, `LATEST`): a day inside each end of the calendar, so a day added to a due date or a zone
   read in UTC never leaves it. A time outside is refused in words when it is written; one kept before
   this rule reads as no time (`due_by` answers none), so no list fails on it. The text is kept as it
   was written.

## Consequences

- A figure, a count or a decision to drop a part never depends on which records fit on one page.
- A time a source writes outside the range is refused, so a routine that reads a page dated 9999-12-31
  keeps nothing for it rather than a record no computation can use.
- A computation now holds every latest revision of the kinds it reads in memory at once. For the kinds
  pending and the report read (requests, promises, stats, tracks) that is one row per key.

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

## Decision

1. **What the daemon computes reads every key.** `Records.every` answers the latest revision of every
   key, however many; `Records.latest` keeps its page and is what the wire answers. Pending
   (`pending.gather`), the report's figures (`report.compute.matching`, so every block kind) and
   forgetting a source (`report.forget`, through `matching`) read `every`. The 500 limit on the wire is
   unchanged. It is never raised to hide a wrong total.

## Consequences

- A figure, a count or a decision to drop a part never depends on which records fit on one page.
- A computation now holds every latest revision of the kinds it reads in memory at once. For the kinds
  pending and the report read (requests, promises, stats, tracks) that is one row per key.

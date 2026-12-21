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
- Pending settled an `unknown` receipt when any receipt with its key said `ok` or `failed`. A failure
  before an uncertain try hid it, and two uncertain tries of one action were two lines. Track S
  (ADR 0056) left one case open: a re-send the person asked for that Gmail refused wrote a `failed`
  receipt with the send's key, which settled the `unknown` one of the first try, while the card still
  waited and said the first try may have gone. Once declined, nothing said so any more.
- `GET /spaces`, the first request of every window, read each project's summary and its whole pending
  view one by one: about eleven reads per empty project and sixteen per busy one, and every waiting
  card in the store again for each project. Measured on this branch before the change (in-memory
  store, the test client, 15 runs on one Windows ARM64 computer): 551 SELECTs for 50 empty projects;
  3,201 SELECTs and a median of 209 ms for 200 busy projects; 576 ms once the store also held 50,000
  decided cards. (Astra measured 451 for 50 empty projects at `f1ec440`, before the reads wave 1 added.)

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
3. **The latest outcome per key decides what may have happened.** A key is one action's attempts
   (ADR 0056); attempts stay history, and pending reads them as one:
   - a key may have happened while its newest `unknown` receipt has no `ok` after it, wherever that
     `ok` was written (a run, a settle on waking, a twin's reconcile);
   - a `failed` attempt ends only itself. A refusal says the attempt it ends did not go, and nothing
     of an earlier one: a re-send the person asked for that is refused leaves the first try's
     `unknown` standing;
   - a key is one line, its newest `unknown` receipt;
   - a waiting card of the project that carries the key says it instead, as before. Declined, the card
     says nothing any more, and the receipt is listed: the first try may still have gone, and the
     person is told so in one line, with "check before trying again";
   - a twin's automatic send keeps its rule (ADR 0056): listed while a mission keeps its key pending.

   So the open case is coherent: while the card waits it is the one line and says the send may have
   gone; declined, the `unknown` receipt says it. Settled `unknown` keys are read in one query per
   project, never one per key.
4. **The project list costs the same at any size.** `GET /spaces` reads what waits in every project
   at once, at one `now` for the whole request (`pending.counts_all`): one grouped read each for the
   waiting cards, what may have happened (by the rules of item 3, in SQL), the open requests and
   promises (`Records.open_everywhere`, then `overdue` in code), the routines' last runs
   (`Routines.last_outcomes`) and the spans asleep (`wake.missed_now`). The summaries take three more
   (`Spaces.list`: the projects, every project's memory counts and its newest open draft). Eight
   SELECTs in all, at 5 projects as at 200; the bound held by a test is 12. Two partial indexes serve
   the hot reads: `cards_waiting` (cards waiting, by project) and `receipts_unknown` (unknown receipts,
   by project and key). The list carries counts only; a project's own `GET /spaces/{id}` and
   `GET /spaces/{id}/pending` still read its full view. The two paths are held equal by a test over a
   fixture that seeds every kind that waits and every rule that leaves one out. Counts are never
   cached by time: a deadline passes with no row changing, so they are counted on every read.

## Consequences

- A figure, a count or a decision to drop a part never depends on which records fit on one page.
- A time a source writes outside the range is refused, so a routine that reads a page dated 9999-12-31
  keeps nothing for it rather than a record no computation can use.
- An `unknown` stays on the list until an `ok` with its key: there is no way yet to mark one checked,
  and a declined card's send is not looked for again on waking.
- Measured after the change, the same way: 8 SELECTs for 50 empty projects (median 3.9 ms), for 200
  busy projects (10.3 ms) and with 50,000 decided cards besides (10.3 ms).
- Two indexes more to keep: a waiting card adds one index entry until it is decided, and an `unknown`
  receipt one for as long as it is kept.
- Pending's rules now live twice, in `pending.build` and in the grouped SQL. A change to one without
  the other fails `tests/test_spaces_list_cost.py`.
- A computation now holds every latest revision of the kinds it reads in memory at once. For the kinds
  pending and the report read (requests, promises, stats, tracks) that is one row per key.

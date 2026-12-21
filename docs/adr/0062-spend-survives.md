# 0062 - Spend survives: every call that reached the provider is on the ledger

Status: accepted; amends [0043](0043-spend-limits-are-checked-before-the-call.md)
Date: 2026-12-21

## Context

[ADR 0043](0043-spend-limits-are-checked-before-the-call.md) checks each model call against a
project's limits before it is made. Two council reviews of the overnight backend (21 Dec) found that
what it counts against those limits does not hold up.

- **A call that failed or was abandoned counted as nothing.** `spent()` summed only `ok = 1` rows. A
  stream that broke after its first words was billed by the provider and counted as $0. The turn
  wrote its ledger row after the stream ended, inside the hold, so a stream closed by a client that
  went away (`close()` on the turn's generator) wrote no row at all, and its hold was released.
  Reproduced: a turn closed after its first words left no row and $0 spent, and a call cut off after
  its first words left an `ok = 0` row with no cost.
- **A call with no reported usage was counted in memory only.** Its estimate went into a dictionary
  on the `Spend` object (`_unreported`), so a restart forgot it. Reproduced: a new `Spend` on the same
  store read $0 where the first read $0.43.
- **The month was read by scanning the whole ledger.** `spent()` matched `substr(ts, 1, 7) = ?` on a
  table with no index, before every metered call. Measured at 300,000 rows over 50 projects (in
  memory, the mean of 50 calls): 13.0 ms a call, and `EXPLAIN QUERY PLAN` said `SCAN ledger`.

## Decision

1. **Every call that reached the provider writes one ledger row, however it ended.** The hold writes
   it: leaving `Spend.held` writes the call's row in a `finally` and releases the hold. A call
   answered, failed (the engine's reason is the row's `error`), or was left mid-stream when its
   reader went away (`error`: "The reply was left before it finished"). Its cost is:
   - its reported usage, priced at list prices (or the engine's own figure, as a CLI reports);
   - else, when the call **reached the provider**, its estimate (the one it was held at), with
     `cost_estimated` set. A call reached the provider when the engine handed back a chunk or a
     usage, or answered;
   - else none. A call that never connected, or that the provider turned away before its first chunk,
     cost nothing, and its row says so with no cost.

   The row has no tokens when no usage came, so a cost without tokens reads as the estimate it is.
   `spent()` sums every metered row of the month, `ok` or not; nothing of it lives in memory, and
   `_unreported` is gone. The per-turn budget counts the same cost.
   - The doors pass the engine's answer through `Hold.watch` (an agent run through `Hold.see`):
     `turn.py` (`_rounds`, `_agent`), `drafts/author.py` (`call_measured`), `routines/context.py`
     (`call`). `turn._record` is gone; the hold is the one place a model call is ledgered.
   - A routine run charges a failed call that cost something (`charge_since`), and never charges a
     call that cost nothing as unpriced.
   - **A retried call (E's open line, ADR 0059).** The Claude API engine tries a call the API turned
     away (429, 529, 5xx) at most twice more, inside one `complete`, so one hold covers every attempt
     and the call has one row. An attempt turned away with an error status handed back no chunk and
     no usage, so it is taken as unbilled, the same as a call that never connected. A stream that
     broke after it began is counted at its estimate, and the engine never retries one.
2. **A month is a range of stamps, served by an index.** `ledger(space_id, ts)` is indexed
   (`ledger_space`), and a month's spend is `space_id = ? AND ts >= first day AND ts < next month's
   first day` (`spend.month_range`). Ledger stamps are UTC ISO 8601 to the second, so they compare as
   text in time order. The month stays the calendar month in UTC: the last second of a month counts
   in that month, and the first second of the next month counts in the next, across a year too.
   - Measured on the same 300,000 rows: 0.12 ms a call (the mean of 200), and the plan reads
     `SEARCH ledger USING INDEX ledger_space (space_id=? AND ts>? AND ts<?)`.
   - The index serves the ledger's other per-project reads too: the costs page filtered by project,
     and a twin's week.

## Consequences

- A limit holds across a crash of the reader: a reply left half-said costs its estimate, and the next
  call that would pass the limit is refused.
- The figure is high when a call was cut off early, since the whole reply bound is counted. It is
  labelled est., and no smaller figure is known.
- If a provider bills an attempt it turned away with an error status, that attempt is not counted.
  Neither provider reports usage on such an answer, so Athena has no figure for it.
- Every ledger row with a cost and no tokens is an estimate from the call's size and reply bound. The
  costs page already marks every row's cost `est.`; its footnote ("list prices times the words she
  read and wrote") does not yet say that some rows are reserved bounds.
- The check before each call no longer grows with the ledger.

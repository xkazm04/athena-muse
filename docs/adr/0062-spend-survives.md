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
- **A running call's hold lived in memory.** `Spend._held` was a dictionary, so a restart mid-call
  forgot the hold, and the call's row was never written. A second `Spend` on the same store, or a
  second connection to the file, saw nothing held. Reproduced: a new `Spend` read $0 held while a call
  held $0.43, and after a restart mid-reply the call was on no ledger and the next call passed a
  limit it should have met.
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
2. **A hold is a row, so a restart neither loses it nor counts it twice.** `spend_holds` keeps each
   running metered call's estimate: its project, surface, engine, model and tag, when it began, and
   when its first chunk or usage came (`reached`).
   - **Reserve.** The check (the month's ledger rows plus every hold of the project) and the hold's
     insert are one `BEGIN IMMEDIATE` transaction. Two calls at once, in this process or another on
     the same file, cannot both take the last of a limit. No transaction is held across the call.
   - **Reached.** The first chunk or usage marks the hold, in a short write of its own.
   - **Settle.** Deleting the hold and writing the call's ledger row are one transaction.
   - **Recover.** At start (`Daemon.open`, before anything runs), each hold the last run left
     becomes its call's row and goes, in one transaction (`Spend.recover`). A hold marked `reached`
     counts its estimate (`error`: "Athena stopped before this call ended", `cost_estimated`). Its
     stamp is the time of its first chunk, so it falls in the month the call ran, and its latency is
     the time to that chunk. A hold never reached counts nothing ("Athena stopped before this call
     was answered").
   - **Never twice.** A call whose hold is already gone when it ends, while its project stands, was
     settled by a later start, and writes no second row.
   - **A hold is held whatever month it began in**, since its call's row lands in the month it ends.
   - **An engine not paid per call, or a model with no listed rate, holds nothing** and writes no
     hold row. Its call still writes its ledger row when it ends, as before. A crash in the middle of
     such a call leaves no row, and it cost no money per call.
   - **Erase.** A project's holds are erased with it (`store.SPEND_TABLES`): its limits go with it.
     A call that is still running then files its row under `ERASED_SPACE` when it ends ([ADR
     0058](0058-forget-holds.md)), as does any call whose project is gone. That closes a gap: a call
     in flight during an erase used to write a row under the erased id.
   - **Export.** `spend_holds` is in `KEPT_OUT`: the calls running when a bundle is made, each of
     which the ledger carries once it ends. This follows `operations` (ADR 0056).
3. **A month is a range of stamps, served by an index.** `ledger(space_id, ts)` is indexed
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
- A restart mid-call costs the call's estimate, never the call twice; a call cut off before its first
  chunk costs nothing.
- Every metered call takes two short write transactions more than before (the hold, and its first
  chunk), plus the settle. Calls on a plan or on this computer take none of them.
- A second process that opens the daemon on a live data folder (a command-line tool through
  `Daemon.open`) recovers the live daemon's holds as if it had stopped. The live call's own row is
  then not written, and the recovered row says the call stopped. The replay track (B6) is making
  its command line read-only, with no recovery.
- The check before each call no longer grows with the ledger.

# 0043 - Spend limits are checked before the call, not counted after it

Status: accepted; amended 2026-12-21 by [0062](0062-spend-survives.md): every call that reached the provider
writes a ledger row in the hold's `finally`, failed and abandoned ones too, at its usage or else its
estimate (est.), so a call without usage is kept on the ledger, not in memory (§5); a hold is a row
checked and written in one transaction, and a hold a restart finds becomes its call's row (§5); a
reported cache read or write is priced at its own rate (§2's rate); and a month's spend is read through
the ledger's `(space_id, ts)` index as a range of UTC stamps
Date: 2026-12-21

## Context

Athena's model calls were priced only after they ran. The ledger kept each call's cost from the engine's usage at list prices (est.), and a routine stopped at its own ceiling once its spend had reached it. Nothing stopped a project from spending more than the person meant, and nothing checked a call before it was made.

The target product asks for spend limits per project and per turn, refusing a call before it is made when it would pass a limit or when its rate is unknown. Engines on the person's plan or local must still run.

Model calls leave the daemon through three doors:

- the turn's rounds and its agent run (`turn.py`), for chat and design turns;
- `drafts.author.call_model`, for a draft's steps, the report's composition and a twin's lines;
- `routines.context.call`, for a routine's reads.

## Decision

1. **A project has two optional limits**, in US dollars at list prices (est.). They are stored as `spaces.spend_month_usd` and `spaces.spend_turn_usd`; absent means no limit, and the core has none.
   - `month_usd` caps the calendar month in UTC.
   - `turn_usd` caps one turn.
   - On the wire, `GET /spaces/{id}/spend` answers `SpendView`: the limits, this month's spend, what calls running now hold, and `cost_estimated: true`.
   - `POST /spaces/{id}/spend` sets the limits (`SpendCapsBody`, where null clears a limit). A limit is more than $0 and at most `SPEND_CAP_MAX`.
2. **Every call is estimated before it is made** (`spend.guess`, pure):
   - input tokens from what is about to be sent (characters / 4, rounded up);
   - output tokens from the engine's `max_tokens`;
   - the rate from `engine/prices.py`.

   The Muse API engine now sends `max_tokens` (8192), so the estimate's output is a bound the API keeps, not a hope. An engine that names no bound is estimated at 8192.
3. **Only metered engines are limited.** An engine whose manifest bills the person's own key per token (ADR 0034) is metered: the Muse API and the Claude API. Claude Code and Muse Code run on the person's plan, and a local model and the scripted engine run on this computer. Calls on those engines are not money per call, so they are never refused, even with an unknown rate, and never counted against a limit. Claude Code's own list-price figures stay on the ledger, labelled est.
4. **Refusals come in plain words, before anything is called** (`spend.refusal`, pure). A call is refused when:
   - its estimate would take this month's metered spend, plus the holds of calls running now, past `month_usd`;
   - its estimate would take this turn's spend past `turn_usd`;
   - a limit is set and the model has no listed rate, because a call that cannot be priced cannot be held to a limit.
5. **Reserve, then reconcile.** The check and the hold happen under one lock, so two calls at once cannot both take the last of a limit. When the call ends:
   - a call that answered with usage: its priced ledger row replaces the hold;
   - a call that failed: the hold is released;
   - a metered call that answered without usage: its estimate is kept as spent. It was paid for, and no smaller figure is known. The ledger row stays unpriced, because the ledger never guesses.
6. **A turn is a chat or design turn's calls together.** `turn.py` passes a `Budget` into its rounds and agent run. It is passed explicitly rather than held in a context variable, because a turn's stream is driven across threads.

   Any other call is a turn of its own: a draft's step, a composition, a twin's line, a routine's read. A routine keeps its own run ceiling as well.
7. **Where a refusal shows:**
   - A turn ends with its `error` event (`engine_unavailable`, the engine not used) carrying the reason, and the stopped turn keeps the reason (ADR 0024).
   - `call_model` raises `EngineError` with the reason, so each caller's existing plain-words path shows it.
   - A routine's read raises `CeilingReached`, so the run ends partial with the reason as its note.

## Consequences

- A person who sets a limit knows Athena will not pass it on the Muse API, and is told why, in dollars (est.), before anything is spent.
- The estimate is deliberately high, because the whole reply bound is reserved. A limit therefore stops a turn a little before the money would actually run out.
- No new error word: the wire and the desktop's error handling are unchanged.
- **Known gaps:**
  - The spend of calls that reported no usage is kept in memory, so it is forgotten when the daemon restarts.
  - No window sets the limits yet; the route does.
  - Core turns have no limit.
  - Peer-served calls on another device are that device's to limit.

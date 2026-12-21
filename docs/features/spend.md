# Spend limits

A project may cap what Athena spends on engines billed per token on the person's own key (the Muse API, the Claude API and OpenAI's API, read from their manifests): in a calendar month and in one turn. Every model call is estimated, checked and held before it is made. Decisions: [ADR 0043](../adr/0043-spend-limits-are-checked-before-the-call.md), amended by [ADR 0062](../adr/0062-spend-survives.md).

## How it works

- **Limits.** `POST /spaces/{id}/spend` sets `{month_usd, turn_usd}` in US dollars at list prices (est.); null clears one. `GET /spaces/{id}/spend` answers the limits, this month's spend (UTC), what running calls hold, and `cost_estimated: true`. The limits are columns of the project's row; the core has none.
- **Cache tokens.** Where the engine reports them (the Claude API, OpenAI's API), the input tokens its prompt cache served and wrote are priced at their own rates from the provider's list (`prices.CACHE`; a write at the higher of the two write rates). Every other input token is priced at the input rate (ADR 0062).
- **OpenAI's prices** ([ADR 0095](../adr/0095-openai-on-the-persons-key-and-an-engine-tried-before-it-is-chosen.md)) are its Standard tier for the eight `gpt-6` models (read 2026-12-21), est.: past 272,000 input tokens every token of the call is at the long rate (`prices.LONG`). Its bound is `max_completion_tokens` 16000, reasoning included. A model not listed is unpriced and refused under a cap.
- **The month.** A month's spend is read as a range of UTC stamps through the ledger's `(space_id, ts)` index: 0.12 ms a check at 300,000 rows, where a scan took 13.0 ms (measured, ADR 0062). Its last second counts in it, and the next month's first second in the next.
- **The estimate.**
  - Input comes from the prompt's size (4 characters a token).
  - Output comes from the engine's `max_tokens`. The Muse API is now sent 8192 and the Claude API 16000, so the bound is real.
  - The rate comes from `engine/prices.py`.
- **The refusal.** A call is refused before anything is called when:
  - its estimate would pass the monthly limit (with the month's metered spend and other running calls' holds);
  - its estimate would pass the per-turn limit (with the turn's earlier calls);
  - a limit is set and the model has no listed rate.

  The reason names the amounts, marked est.
- **Plan and local engines run free of limits.** Claude Code, Codex, Muse Code and the simulated engine are never refused and never counted.
- **Reserve, then record.** A running call holds its estimate. Leaving the hold writes the call's one ledger row, in a `finally`, however it ended: answered, failed, or left mid-stream when its reader went away (ADR 0062). The row's cost is its reported usage, priced; else, once the call reached the provider (a chunk or usage arrived), its estimate, labelled est.; else none. The month's spend is the sum of every metered row of the month, so a restart forgets none of it.
- **Durable holds.** A metered call's hold is a row (`spend_holds`), checked and written in one transaction, so two calls at once cannot both take the last of a limit, even from two connections. Its first chunk marks it. At start, a hold the last run left becomes its call's row: its estimate if the call had reached the provider, stamped when it did; nothing if not. A call's own end never writes a second row. A project's holds are erased with it; a call still running then files its row as erased (ADR 0062).
- **Where it shows.**
  - A chat or design turn ends with an error carrying the reason, and the turn is kept with it.
  - A draft's step, the report's composition or a twin's line fails with the reason.
  - A routine's run ends partial with the reason as its note.
  - An engine tried before it is chosen (`POST /engines/{id}/probe`, ADR 0095) answers `ok: false` with the reason, and nothing is sent. Its record shows the call's cost before it is made (its bound, "At most est.") and after (what it counted, est.); its row is on the ledger as surface `probe`, tag `candidate`, in no project.
- **Code.**
  - `src/athena/spend.py`: `guess`, `refusal`, `Spend`, `Budget`.
  - The doors: `turn.py` (`_rounds`, `_agent`), `drafts/author.py` (`call_model`), `routines/context.py` (`call`), and `engine/candidate.py` (`try_engine`). Each passes the engine's answer through `Hold.watch`; the hold writes the ledger row.

## Tests

- `tests/test_spend.py`:
  - the estimate and the refusal rule;
  - on the turn path: the monthly limit, a run under it reconciled, the per-turn limit across two rounds, the unknown rate, a plan engine, no usage and a failure, and a second call held out by a running one;
  - on other surfaces: a routine's read and a draft's step;
  - the Muse API's bound;
  - the route;
  - a database from before the limits.
- `tests/test_contract_spend.py`: the shapes, the largest limit and the route on both sides.
- `tests/test_spend_survives.py` (ADR 0062): a reply left mid-stream (one estimated row, and the next call refused at the limit), a call cut off after its first words, one that never connected, a call with no usage read the same by a new `Spend`, a draft's step and a routine's read cut off, a routine charged for a failed call, an agent run left mid-reply; a hold seen from a second connection, a restart mid-reply (one row at the estimate, the limit held, the old run's end writing nothing more), a restart before the first chunk, a call cut off by a restart in the month it ran, and an erase mid-call; cache reads and writes priced at their own rates (Haiku's long-prompt rates too), the Claude API's cache counts at the start, the close and unstreamed, and a cached call on the ledger; the month read through the index (its query plan), and the month's edges in UTC.
- `tests/test_engine_meta.py` (ADR 0062): a Muse API reply whose usage lacks either count reads as unknown, so the call keeps its estimate rather than costing $0, and a later stream chunk without counts keeps the counts an earlier one reported.

## Open

- No window sets or shows the limits yet.
- Core turns have no limit.
- The costs page's footnote says every cost is list prices times the words read and written; a row with a cost and no tokens is the call's reserved estimate (ADR 0062), and the page does not say so yet.

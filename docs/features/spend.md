# Spend limits

A project may cap what Athena spends on engines billed per token on the person's own key (the Muse API, the Claude API and OpenAI's API, read from their manifests): in a calendar month and in one turn. The person may also cap a month over every project. Every model call is estimated, checked and held before it is made. Decisions: [ADR 0043](../adr/0043-spend-limits-are-checked-before-the-call.md), amended by [ADR 0062](../adr/0062-spend-survives.md); the cap over every project, [ADR 0083](../adr/0083-openai-engines-are-planned-and-one-cap-covers-every-project.md) (5) and [ADR 0090](../adr/0090-the-first-run-is-the-lumen-setup.md) (4). What a key costs across every project, against a budget that only warns, is in [Plans and budgets](usage.md).

## How it works

- **Limits.** `POST /spaces/{id}/spend` sets `{month_usd, turn_usd}` in US dollars at list prices (est.); null clears one. `GET /spaces/{id}/spend` answers the limits, this month's spend (UTC), what running calls hold, and `cost_estimated: true`. The limits are columns of the project's row; the core has none.
- **One cap over every project.**
  - **All projects at once** (ADR 0219). `GET /spend/projects` answers every project's month, holds, limits and plan use in one read; the page of all projects shows it in the sky and sets a limit in the talk about one (`places/projects/{money.ts,Spending.tsx}`).
  - **Routes.** `POST /spend` sets `{month_usd}` (more than $0, at most $10,000, a number, not a bool) or clears it with null. `GET /spend` answers the month (UTC), what every project spent (`spent_usd`) and holds (`held_usd`), `cost_estimated: true`, `month_usd` when set, the metered engines and the others with why (on the person's plan, or on this computer: never metered and never refused by a limit). A change publishes `spend_changed` with no `space_id`.
  - **Storage.** It is one row of the `settings` table, `spend_month_usd`; a row that does not read as a cap reads as none.
  - **The rule.** It counts every metered row of the month, the core's and erased projects' too, plus every running call's hold. A metered call, the core's included, passes its project's caps and this one in the one transaction that writes its hold. When it would pass both monthly limits, the reason names the one with less room left; the cap over every project says so in those words. With this cap set, a model with no listed rate is refused too.
  - **Speed.** The month over every project is read one project at a time through the ledger's `(space_id, ts)` index. That took 0.30 ms at 300,000 rows in 62 projects with 1,000 rows in the month, where a scan took 11.4 ms (measured on a synthetic in-memory ledger, development machine).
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
- **The [free trial](trial.md) is a gift** (`billing: "gift"`, `spend.GIFT`). Its calls are priced and on the ledger, but they are ours to pay: no limit of the person's refuses them, they hold nothing, and no sum of the person's money has them in it. Our service holds their limit.
- **Reserve, then record.** A running call holds its estimate. Leaving the hold writes the call's one ledger row, in a `finally`, however it ended: answered, failed, or left mid-stream when its reader went away (ADR 0062). The row's cost is its reported usage, priced; else, once the call reached the provider (a chunk or usage arrived), its estimate, labelled est.; else none. The month's spend is the sum of every metered row of the month, so a restart forgets none of it.
- **What a provider reported is booked, however the call ended** (ADR NEXT-p).
  - A Claude API stream that broke, was stopped or was left books the input its `message_start` reported
    and an estimate of the output that came (4 characters a token, thinking and tool input included).
    OpenAI and Muse report usage only at the end, so a broken call keeps its reserved estimate unless the
    counts had arrived.
  - A Claude refusal reports usage whether or not Anthropic bills it
    ([its pricing](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback/pricing),
    read 2026-12-23). After any output it is billed. Before any output it is billed in `bio`,
    `frontier_llm` and `reasoning_extraction`, and booked at $0 in `cyber`, `cryptanalysis`,
    `general_harms` or with no category. A category Athena does not know is booked as billed, so a limit
    is never passed unseen.
  - A refusal or filter on OpenAI's API or Muse books the usage it reported.
  - Claude Code's error results book their reported tokens and cost.
- **Durable holds.** A metered call's hold is a row (`spend_holds`), checked and written in one transaction, so two calls at once cannot both take the last of a limit, even from two connections. Its first chunk marks it. At start, a hold the last run left becomes its call's row: its estimate if the call had reached the provider, stamped when it did; nothing if not. A call's own end never writes a second row. A project's holds are erased with it; a call still running then files its row as erased (ADR 0062).
- **A turn that files a card makes one more call** (ADR NEXT-w, [Settings](settings.md)): after the card
  she reads the result and answers, or files the next thing asked for. Each such call is estimated, held and
  booked like any other, and a limit that refuses it ends the turn with the reason; the cards filed stand.
- **Where it shows.**
  - A chat or design turn ends with an error carrying the reason, and the turn is kept with it.
  - A draft's step, the report's composition or a twin's line fails with the reason.
  - A routine's run ends partial with the reason as its note.
  - An engine tried before it is chosen (`POST /engines/{id}/probe`, ADR 0095) answers `ok: false` with the reason, and nothing is sent. Its record shows the call's cost before it is made (its bound, "At most est.") and after (what it counted, est.); its row is on the ledger as surface `probe`, tag `candidate`, in no project.
- **Code.**
  - `src/athena/spend.py`: `guess`, `refusal`, `Spend`, `Budget`.
  - The doors: `turn.py` (`_rounds`, `_agent`), `calls.py` (`call_model`), `routines/context.py` (`call`), and `engine/candidate.py` (`try_engine`). Each passes the engine's answer through `Hold.watch`; the hold writes the ledger row.

## What it came to, told truthfully

- **Billed and plan use.** `GET /ledger`'s totals and months carry `cost_usd`, what the person's own keys were
  billed (`spend.METERED`, the calls the monthly cap counts), `plan_calls` and `plan_usd` (what plan use
  would cost at list prices, est.) and `unpriced` (billed calls with no known price; a call that failed before
  any answer and a check of a key are not counted). `ledger.money_columns` is the one definition; a project's
  outcome reads it too. `gift_calls` and `gift_usd` are what the [free trial](trial.md) took, said only where there was one.
- **In words** (`lumen/locale/cost.ts`): the billed figure first, then plan use as worth at list prices and the
  unpriced calls; "Nothing billed" when all is on a plan, never $0 for a call with no price. Costs (glance,
  months, the total with what it covers, each call), the book's costs panel and the outcome say it so.
- **Near the cap** follows the share of a budget the person asked to be told about (`notify_budget_pct`,
  10 to 100 percent, default 80).
- **ADR NEXT-ae: money billed and the worth of plan use are never one figure** (24 December 2026). Claude
  Code reports its list price as a cost, so Costs showed dollars nobody was billed, beside a cap that did not
  count them; a call with no price read as $0. One figure with a footnote was the other way: the number a
  person reads first would still not be what they pay.
- **Tests.** `tests/test_spend_global.py` (the Costs month and the cap agree over one ledger),
  `tests/test_develop.py`, `lumen/settings/settings.test.tsx`, `lumen/places/book.test.tsx`.

## Tests

- `tests/test_spend.py`:
  - the estimate and the refusal rule;
  - on the turn path: the monthly limit, a run under it reconciled, the per-turn limit across two rounds, the unknown rate, a plan engine, no usage and a failure, and a second call held out by a running one;
  - on other surfaces: a routine's read and a draft's step;
  - the Muse API's bound;
  - the route;
  - a database from before the limits.
- `tests/test_contract_spend.py`: the shapes, the largest limit and the route on both sides.
- `tests/test_spend_global.py` (ADR 0083, 0090), the cap over every project:
  - the route with no cap, set and cleared, each bad body refused with nothing changed, and the event;
  - the core's and erased projects' rows counted, and the month read through the index;
  - a call refused by it when its project has no cap, a core turn, and the lower of both caps named;
  - another project's running call holding its estimate against it;
  - a plan engine never refused nor counted, and an unknown rate refused.
- `tests/test_spend_survives.py` (ADR 0062): a reply left mid-stream (one estimated row, and the next call refused at the limit), a call cut off after its first words, one that never connected, a call with no usage read the same by a new `Spend`, a draft's step and a routine's read cut off, a routine charged for a failed call, an agent run left mid-reply; a hold seen from a second connection, a restart mid-reply (one row at the estimate, the limit held, the old run's end writing nothing more), a restart before the first chunk, a call cut off by a restart in the month it ran, and an erase mid-call; cache reads and writes priced at their own rates (Haiku's long-prompt rates too), the Claude API's cache counts at the start, the close and unstreamed, and a cached call on the ledger; the month read through the index (its query plan), and the month's edges in UTC.
- `tests/test_engine_meta.py` (ADR 0062): a Muse API reply whose usage lacks either count reads as unknown, so the call keeps its estimate rather than costing $0, and a later stream chunk without counts keeps the counts an earlier one reported.

## Open

- No window sets or shows the limits yet.
- Core turns have no limit of their own; the cap over every project holds them.
- A project's rules (`GET /spaces/{id}/rules`) list its own limits, not the cap over every project.
- The costs page's footnote says every cost is list prices times the words read and written; a row with a cost and no tokens is the call's reserved estimate (ADR 0062), and the page does not say so yet.

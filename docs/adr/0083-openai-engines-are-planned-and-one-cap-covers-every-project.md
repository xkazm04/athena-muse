# 0083 - OpenAI's engines are named before they are built, and one monthly cap covers every project

Status: accepted
Date: 2026-12-21

## Context

The owner chose Anthropic and OpenAI first, each on a plan or on a key. The daemon has Anthropic on
both (the Claude API on a key, Claude Code on a plan) and no OpenAI. The setup offers each engine with
whether its program is signed in, tries one before it is chosen, and offers its models. A project may
cap its own spending (ADR 0043), but nothing caps the month across projects, and the ledger answers
only a grand total.

## Decision

1. **Two engines are named now and offered as planned.** `openai_api` (OpenAI's API on the person's
   key) and `codex` (the Codex CLI on their OpenAI plan) join `EngineId`, before `local`. Their
   manifests declare where the words go, who pays and how they sign in; their capabilities are empty
   because no adapter exists. A new readiness, `planned`, comes before every other rule: Settings
   offers them with the reason ("Not built yet: the engines track builds ..."), choosing one for
   Settings or a project is refused like an engine that cannot run (503 `engine_unavailable`), and
   `ATHENA_ENGINE` naming one stops the turn on that reason. No other engine takes the turn (ADR
   0032). The engines track takes an engine out of `engine.PLANNED` when it builds its adapter.
2. **OpenAI's key is kept now.** `KeyProvider` gains `openai`, read from `OPENAI_API_KEY` or sealed
   like the others (ADR 0033), and `KeySources` says where it rests. A key builds nothing by itself.
3. **A plan engine says whether it is signed in.** `EngineOption.sign_in` (`signed_in`,
   `signed_out`, `unknown`) is on every engine that signs in through its program, and reads
   `unknown` until the engines track asks the program. Settings never guesses.
4. **Try before choosing, and list the models.** `POST /engines/{id}/probe` probes an engine that is
   not chosen, under local-only and the manifest's hosts as a turn would be, and chooses nothing.
   `GET /engines/{id}/models` lists its models, saying whether the provider answered the list or it
   is Athena's own. Both answer 501 until the engines track builds them.
5. **One cap over every project, on metered engines only.** `GET /spend` answers this calendar
   month (UTC) across every project, the cap (`month_usd`, absent for none), the engines that are
   metered and the ones that are not with why: an engine on the person's plan or on this computer is
   never metered and never refused by a cap, and says so. `POST /spend` sets or clears it. A call
   must pass both its project's cap and this one. The setup track builds both routes.
6. **The ledger totals months when asked.** `GET /ledger?months=N` (1 to 24) adds the newest N
   calendar months that have calls, newest first, over the same rows as the totals (one project's
   with `space`). Without `months` the answer is as it was.

## Consequences

- Settings lists eight engines; OpenAI API and Codex show their reason and cannot be picked.
- OpenAI's API is metered from the start: its manifest bills the person's key, so its calls count
  against every cap once it runs, and a cap holds a model whose rate is unknown to no calls.
- The desktop's engine maps gain both engines; a window that lists engines shows a planned one
  with its reason, as the prototype shows anything not built.

Amended 2026-12-21: neither engine is planned now. Codex is built by
[ADR 0067](0067-codex-is-an-engine-with-only-athenas-tools.md) (its sign-in read as point 3 says, its
models asked of `codex debug models`) and OpenAI's API by
[ADR 0095](0095-openai-on-the-persons-key-and-an-engine-tried-before-it-is-chosen.md). The planned
mechanism stays, empty, for an engine a later version names before its adapter exists.

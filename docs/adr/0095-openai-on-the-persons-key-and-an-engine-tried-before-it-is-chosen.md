# 0095 - OpenAI's API runs on the person's key, and an engine is tried before it is chosen

Status: accepted
Date: 2026-12-21

## Context

The setup offers Anthropic and OpenAI, each on a plan or on a key (ADR 0083). The contract named
`openai_api` and `codex` as planned, kept an OpenAI key, and stubbed the routes that try an engine
before it is chosen and list its models. The engines track builds what makes OpenAI on a key real and
lets the setup try an engine first. Codex on the plan is built elsewhere (ADR 0067) and stays planned
here.

## Decision

1. **`openai_api` is OpenAI's Chat Completions on the person's key**, over httpx like the other HTTP
   engines (no SDK), with the Claude API's capabilities on the engine seam: tools, streaming and usage.
   - The turn already speaks Chat Completions, so its messages and tools go as they are, but a system
     message goes as `developer` and the bound is `max_completion_tokens` (16,000, reasoning included):
     OpenAI's reference says current reasoning models take `developer` in place of `system` and refuse
     the deprecated `max_tokens` (read 2026-12-21). Chat Completions, not the Responses API, because
     the turn speaks it and OpenAI still serves it; Responses is only recommended for new projects.
   - It fails closed as the Claude API does (ADR 0059): unknown usage stays unknown; 429 and 5xx are
     tried again at most twice on the same model after the wait asked for, never on `insufficient_quota`
     or `x-should-retry: false` or once words have streamed; a stream with neither a finish reason nor
     `[DONE]` is cut off and says so; a reply cut at its length runs none of its tool calls; a refusal
     or the content filter stops the turn. No other model or provider takes a turn.
   - OpenAI's error messages are never quoted, only their code: the one for a wrong key repeats part
     of it.
   - `OPENAI_BASE_URL` (the address OpenAI's own SDK reads) may name only `api.openai.com` over https
     or this computer, like `ANTHROPIC_BASE_URL`.
   - Readiness is the rule every keyed engine has: ready with a key, `no_key` without one, `refused`
     under local-only or for an address off the manifest. It runs only when chosen; a key alone
     never makes it the engine (ADR 0032). The default model is `gpt-6.2-sol`, OpenAI's everyday model.
   - Spend is metered from its manifest (`own_key`). Its prices are OpenAI's Standard tier (read
     2026-12-21), short and long context (past 272,000 input tokens every token is at the long rate),
     cache reads at their own rate and a cache write at the higher of the two write rates, all est.
     A model not in the table is unpriced, never guessed, and under a cap it is not called.
   - No CLI child inherits `OPENAI_API_KEY`.
2. **A plan engine's sign-in is asked of its program, on this computer.** `EngineOption.sign_in` is
   read, not guessed, and `sign_in_reason` says why it is not `signed_in` and what fixes it.
   - Claude Code: `claude auth status --json` (measured on 2.1.354, 2026-12-21: 0.3 s with every proxy
     pointed at a closed port, so it reads local state; signed out, `loggedIn: false` and exit 1).
     `signed_in` only for `authMethod: claude.ai` on `apiProvider: firstParty`; signed in another way
     (an API key from a settings helper, a cloud provider) reads `unknown`, because Athena runs Claude
     Code without the settings that set it. The answer's account details are read past.
   - Codex (ADR 0067): `codex login status`, matched on "using ChatGPT", "Not logged in" and "API key"
     (an API-key sign-in reads `signed_out`: it is not the plan). The line, which can quote part of a
     key, is never kept. The function is ready; while `codex` is planned here, its program is not run.
   - Muse Code reads `unknown`: no command is known that says it without a run.
   - The program runs with its engine's environment (no other provider's key; for Codex no `OPENAI_*`
     or `CODEX_*` variable but its home and certificate), in an empty folder, for at most 15 s. An
     answer is kept 15 s, so Settings, read often, does not run it each time; `GET /settings` reads it
     off the event loop.
     *Amended 2026-12-29:* Settings waits for the program only the first time. After that it shows what is
     kept; an answer older than 5 s is asked for again behind it, and the windows are told when it is
     another. A sign-in or sign-out made in Athena is kept as it ends.
3. **Each engine's models are asked of who serves them, or are Athena's own list, and say which.**
   `GET /engines/{id}/models` answers `source: "provider"` when the provider or program was asked now,
   else `source: "declared"` with `reason` (added to `EngineModels`, Python and TypeScript). A list
   that could not be fetched is never an error: Athena's own list comes back with why.
   - The Claude API: Anthropic's `GET /v1/models`, paged by `after_id` (100 a page, at most 5 pages);
     a retired model is left out, a deprecated one says so.
   - OpenAI's API: OpenAI's `GET /v1/models`, which lists every model of the account (embeddings,
     speech, images) without saying what each serves. Athena keeps the `gpt-` and `o<n>` names that
     carry no word of another kind (audio, realtime, image, search, `-pro` and the like), newest first.
     A model this misses can still be typed; one it keeps that Chat Completions refuses fails with
     OpenAI's code, as any wrong model does.
   - The local model: Ollama's `GET /api/tags` beside its `/v1`, held to this computer request by
     request as the engine is.
   - Claude Code, Muse Code, Muse and the simulated engine: Athena's own list (Claude Code's
     `sonnet`, `opus` and `haiku` are names its `--model` takes; no command lists them).
   - Codex: `codex debug models`, its `list` entries, run as its sign-in is (decision 2). While Codex
     is planned here, its list is empty with the reason.
   - Nothing is asked of a provider under local-only, at an address off the manifest, without a key,
     or with the key store locked. Only the stored key is used: a key not yet stored is tried by the
     probe (decision 4), and listing models never stores one.
4. **An engine is tried before it is chosen with the setup's test call, and the call says exactly what
   leaves first.** `POST /engines/{id}/probe` takes `{model?, key?, preview?}` and answers a
   `CandidateProbe` (a `Probe` with `engine`, `sent`, `reply?`, `sign_in?`, `sign_in_reason?`); `sent`
   is a `ProbeSent` record, the prototype's: to whom, what signs the call in (in words, never the key),
   the exact text, what goes with it, characters, est. tokens, cost est., what is not sent, and `left`.
   - The text is one writing request (the setup's note to summarise), nothing of the person's. An HTTP
     engine sends it as the only message, with no instruction from Athena and no tool, bounded at
     2,048 tokens. A CLI engine is sent the prompt it would get, which the record shows whole, with the
     instruction it is given; every tool is off.
   - It is a real call, not the model card the Settings probe reads: the setup's promise is that the
     person sees the words before they go and an answer after. So `preview: true` exists to show the
     record first, sending nothing, and the call is metered like any other: through the spend hold
     (surface `probe`, tag `candidate`, no project), refused under a cap before anything is sent, on
     the ledger after with what it counted, est. A key's cost is said before the call as its bound
     ("At most est."); a plan's as "est. $0, inside your plan"; a model with no list price as unpriced.
   - Every rule of a turn holds: a planned engine, local-only and an address off the manifest refuse
     it, even with a typed key; a keyed engine needs a typed or stored key; a plan engine's program
     must be on PATH and is asked again whether it is signed in, and a signed-out one sends nothing.
     That fresh answer is kept for Settings.
   - A typed key is checked as a kept key is and used for the call only: it lives in the engine built
     for the call, which is closed after it, is never stored or logged, and is in no answer, ledger
     row or error (the engines quote no provider's message). Only an engine on the person's key takes
     one. Nothing is chosen.
   - `left` is true once the call was made to a provider off this computer, even when it then failed:
     a refused key was still sent. The local model and the simulated engine never set it.

## Consequences

- Settings lists seven built engines and Codex as planned. OpenAI's models beyond the eight `gpt-6`
  ones priced here run unpriced: their ledger rows carry no cost, and a project with a cap refuses them
  until the table names them.
- The setup can show a provider's words, cost and answer before the person keeps a key or chooses an
  engine, and a key that does not work is found before it is stored. A real call costs a fraction of a
  cent on a key and counts on a plan's allowance; the preview costs nothing.
- Settings shows "signed in" only when the program says so. A person who signs in in a terminal sees it
  when they come back to Settings (until 2026-12-29: within 15 s); the setup can ask again at once by trying the engine (decision 4).
- Claude Opus 5.6 and Sonnet 5.6 join the price table at Anthropic's rates (cached 2026-12-10), so a
  person who picks them is metered.

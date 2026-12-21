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

## Consequences

- Settings lists seven built engines and Codex as planned. OpenAI's models beyond the eight `gpt-6`
  ones priced here run unpriced: their ledger rows carry no cost, and a project with a cap refuses them
  until the table names them.
- Claude Opus 5.6 and Sonnet 5.6 join the price table at Anthropic's rates (cached 2026-12-10), so a
  person who picks them is metered.

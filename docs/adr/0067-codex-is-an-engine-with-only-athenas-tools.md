# 0067 - Codex is an engine on the person's ChatGPT plan, with only Athena's tools

Status: accepted
Date: 2026-12-21

## Context

A person with a ChatGPT plan and no Meta or Anthropic key had no engine of their own. The `codex`
program runs on that plan and can be run headless (`codex exec`), as Claude Code is (ADR 0006, ADR 0015).

Codex is a coding agent. Left as it is, it has a shell, a file editor, a web search, sub-agents and the
person's own skills and plugins, none of which pass Athena's gate. What it offers its model was read
from the request itself, sent to a stand-in model server on this computer (measured on codex-cli 0.177.4,
2026-12-21, no plan use):

| A run with | Tools offered to the model |
|---|---|
| the features the design named, off | `apply_patch`, a tool that runs JavaScript, sub-agents, a clock, messages to the user, MCP resource readers; and a list of the person's skills with their folders |
| `agents.enabled=false` and the skills fields off too | the sub-agents and the skills list are gone; the rest stays |
| the model's catalog entry replaced too, no MCP server | none |
| the same, with Athena's MCP server | Athena's tools, and three MCP resource readers of Codex's own |

OpenAI allows a ChatGPT plan to be used through Codex by open-source tools and personal projects that run
locally; paid or hosted use needs their approval (docs, read 2026-12-21). Athena is open source
(Apache-2.0) and runs on the person's computer.

## Decision

1. **`codex` is an engine like the other two CLI wrappers**: offered in Settings when the program is on
   PATH, never picked for the person (ADR 0032), refused under local-only, its manifest `cloud`, `plan`,
   `cli_sign_in` (ADR 0034). A chat turn runs over Athena's MCP server under the turn's lease; the other
   surfaces use op lines.
2. **Codex's tools are taken out, not asked not to be used.** Each feature is disabled by name; fields
   switch off web search, sub-agents and skills; and the run is given the model's own entry from
   `codex debug models` with the file editor, the JavaScript wrapper and the extra tools removed. The
   sandbox stays read-only and the folder is empty.
3. **What a run does is checked against what it may do.** Messages, reasoning, warnings and calls to
   `athena` pass. Any other item, a kind this version has never seen included, ends the process tree
   and then the turn, with the reason. Codex's three resource readers cannot be taken out and are let
   through by name: Athena's server is the only one the run is told of, so they reach nothing else.
   On Windows every CLI engine's process now runs in a job, which ends as one: `taskkill /T` alone left
   14 to 31 of 80 calls with a child still running when stopped while starting it, the job none of 240
   (measured 2026-12-21, 20 calls at once).
4. **A Codex update fails closed.** Codex itself refuses an unknown feature name or `-c` field before it
   sends anything, and Athena turns that into "this version of Codex changed a setting ... update
   Athena". A catalog entry without one of the fields Athena sets is refused the same way.
5. **Athena's instructions replace Codex's** through `model_instructions_file`, apart from the person's
   words on stdin. Codex's notes about the folder, the sandbox and the date are off.
6. **The run stays on the plan.** `OPENAI_API_KEY` and `CODEX_API_KEY` never reach any engine's child, and
   Codex's child gets no `CODEX_*` or `OPENAI_*` variable but `CODEX_HOME` and `CODEX_CA_CERTIFICATE`. A
   Codex signed in with an API key is refused. `forced_login_method` is not used: what it does to a
   sign-in that does not match was not tested, and it could cost the person theirs.
7. **The turn's token is in the child's environment only**, named by `bearer_token_env_var`.
8. **Nothing on the command line needs quoting.** On Windows `codex` is a `.cmd` shim read by `cmd.exe`, so
   files are named relative to the run's folder and values use single quotes.

## Consequences

- Tokens per run fell with the tools: 349 input tokens for one op-line call and 1,564 for one agent run
  with three tools, against 38,760 for the run that kept Codex's instructions (measured, one run each, short
  prompts). A real project turn with two tool calls took 3,802 input tokens and 8.6 s (measured, one run).
- The two checks before a run (`login status`, `debug models`) take about 0.5 s each (measured, one run each) and are made once
  per engine built.
- If a Codex update keeps a feature name but makes the tool permanent, the name is accepted and the tool
  is back. The list in decision 3 then ends the run at the first use, inside the read-only sandbox; it
  does not stop that first use from starting.
- Codex gives its model only the structured half of an MCP answer that has one (measured at the stand-in
  server), so the words beside a filed card do not reach it. The instructions explain the bare card id.
  Any Athena tool that puts more in its text than in its structure loses that here.
- Codex names its models and retires them. A model it no longer offers stops the turn with the ones it does.
- If Athena is ever sold or hosted, this engine needs OpenAI's approval first.

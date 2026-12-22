# 0071 - What is left of a plan is asked of the provider's own program, and what is not known is said so

Status: accepted
Date: 2026-12-22

## Context

Athena runs on a person's Claude or ChatGPT plan through their own programs, or on a provider's API key. A
plan has limits that start again at a set time. The person wants to know how much is used, whether it lasts
until then, and what a key cost this month against a budget. Nothing in Athena knew any of it.

Measured on 2026-12-21, on Claude Code 2.1.354 and codex-cli 0.177.4:

- `claude -p /usage` answers from a command of its own: no model call, no tokens, about 2 s. Its answer is
  prose. When a shell rewrote `/usage` into a path, it became a prompt, which used some of the plan;
- `codex app-server` answers `account/rateLimits/read` in about 0.4 s. Which of its two windows is the week
  differs by plan, and the length of each is in the answer. It drops the answer when its input is closed
  first (4 of 4);
- signed out, neither says 0%: one leaves the figures out, the other answers an error.

A sibling project reads the login files these programs keep and calls an undocumented address with them.
Anthropic's legal page for Claude Code says that developers may not "collect, store, or intermediate Claude.ai
credentials or session tokens" (read 2026-12-21).

## Decision

1. **Only the provider's own program is asked.** No login file is opened, no token is read, no address of a
   plan is called. The Claude question goes over as a list of arguments, never through a shell, and an
   answer counts only when it says it is the `usage` command's own and took no turn. One that took a model
   call is not asked again until the person refreshes or Athena restarts.
2. **Each source is fresh or not by itself.** A failed read never touches the last good one: its figures stay,
   with their time and the reason. A plan is `ok` only when its last read worked and is recent. A limit past
   its reset has no figure until it is read again. What is not known is left out, never 0 (ADR 0059).
3. **What is watched is what is in use.** By default a plan is read while Settings or an open project runs on
   its engine. The person can switch each on or off. Local-only starts no read and ends a running one.
4. **The pace is an estimate from the person's own use**: use against time gone, and a forecast from their
   recent readings. Early in a limit nothing is said.
5. **A key's spend is Athena's own ledger** (est.), in every project and the core, against a budget the person
   sets. What the provider says the whole organisation spent is a second figure, never added to the first. It
   needs an organisation's admin key, which is optional, kept in the seal, and sent only to the cost report.
6. **A budget warns. It refuses no call.** A project's own spend limit (ADR 0043) is what refuses.
7. **Every threshold is a setting**, in one catalogue with its range and default. Fixed in code are only the
   values that match or thin readings: 10 minutes between two tellings of one reset, an hour between two
   readings that say the same, an hour of readings before the recent ones give a forecast.

## Consequences

- Claude Code's words can change with any version. Then the plan reads `unreadable`, with the last figures and
  their time beside it, until the reader is changed.
- A plan's figures include use outside Athena. They say how much is left, not what she used.
- The two cost reports are built from the providers' documents and were never answered by a real one: nobody
  here has an admin key.
- The 5-hour limit's line in Claude Code's answer is read from its form alone; the real answers seen here did
  not have it.

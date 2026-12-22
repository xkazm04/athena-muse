# 0072 - Near a limit, routines that can wait are held, and another account is used only when the person asked

Status: accepted
Date: 2026-12-22

## Context

Knowing that a week is nearly used up (ADR 0071) helps only if something follows from it. A routine that
could run tomorrow can use the last of a plan the person needs tonight. Some people have more than one Claude
account. And the thresholds are the person's to choose, in Settings or by telling Athena.

ADR 0032 lets nothing change an engine or a model by itself. ADR 0064 keeps words from a page or an app from
changing what Athena keeps.

## Decision

1. **A routine waits only when the person marked it as able to.** It is skipped on a tick while the plan its
   engine runs on is used to `hold_at_pct` (95% at first), or its key's budget is reached. A skip is no
   completion, so it runs on the first tick with room. Run now is never held, nor is a chat. A twin's routine
   cannot be marked: somebody is waiting for its answer.
2. **Only a known, fresh figure holds, switches or tells.** Unknown is neither fine nor used up: a routine then
   runs as it always did.
3. **A Claude account is a folder of its own, signed in by Claude Code itself** (`CLAUDE_CONFIG_DIR`). Athena
   keeps where the folder is and what `claude auth status` says: signed in or not, the address, the plan's
   name. She never sees the sign-in. A sign-in given in the environment (`CLAUDE_CODE_OAUTH_TOKEN`) belongs to
   the computer's own account, so it is left out for the others.
4. **She changes account only when asked to.** The person picks one, or switches on `auto_switch`, which is off
   at first. It then moves to a signed-in account with known room in every general limit, the one whose week
   starts again soonest first, and says so. The change reaches the next call, never a running one. No engine or
   model changes with it.
5. **Each notice is told once** for a limit and its reset, or for a month, across restarts. It is marked as told
   only when a window is open to hear it.
6. **In a chat, Athena lists the settings and changes one** (`usage_status`, `usage_settings`, `usage_set`), under
   ADR 0064's rule: in a turn that read outside words she files a card, and nothing changes until it is signed.
   No outside agent, outside host or connected app is offered these.
7. **Only a folder Athena made is ever deleted**, only where she makes them, never through a link. A folder the
   person named is left as it is.

## Consequences

- Anthropic describes a plan's limits as meant for ordinary, individual use. Moving between accounts by itself
  could be questioned; the person was told, and it starts off.
- A routine that can wait may wait for days. The notice says so, and until when.
- An account is as separate as Claude Code keeps it. On macOS it may keep a sign-in in the keychain; there
  nothing was tried.
- Until the screens exist, a routine is marked as able to wait only through `POST /routines/{id}`.

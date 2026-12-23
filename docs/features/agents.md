# Agents - let an outside agent use a project

Built 2026-11-04. Decision: [ADR 0027](../adr/0027-an-outside-agent-works-a-project-through-athena.md). Builds on her MCP server (ADR 0015) and on [Apps](apps.md) (ADRs 0025, 0026).

## What it does

A project's **Agents** section, below Apps, lets the person hand the project to another agent, such as Claude Code or a script, with Athena still in the middle:

- **Let an agent use this project** asks for:
  - a name;
  - how long (30 min, 1 h or 4 h);
  - which parts it may use: the apps, bringing files home, notes, and the report;
  - optionally, **calls it may run without asking**: the app tools that ask first which it may run unattended, up to N times, for M minutes, with files up to X MB.
- The minutes count from your signature, and never past the end of the agent's connection. A grant card whose agent has left, was revoked or ran out of time is set aside with why.
- The MCP config is then shown **once**, with Copy. It is gone from the screen when closed.
- Limits wait for one signature, a card like any other ("Let Seam Claude run ... without asking"). Until it is signed, every call the agent makes that asks first is an ordinary card.
- The list shows each agent's name and the program it is, where it stands (waiting for your signature, connected and when it ends, ended), "x of y" calls used, and its notes. **Revoke** ends it at once.
- An agent's cards say who asks ("Claude asks: ..."). The agent can read the answer to its own cards and leave notes for the next agent.
- A fact an agent asks Athena to remember waits on a card too ("Claude asks: Keep this fact? ... It came from an outside agent, and Athena cannot see what it read."): Athena cannot see what the agent read, other agents' notes included ([ADR 0064](../adr/0064-a-fact-from-a-turn-that-read-outside-words-is-kept-only-once-signed.md)). Signed, it is kept as the agent's.

An agent on another computer is connected in that computer's Athena, to its project. The two cooperate through the app copies the computers share ([Apps](apps.md)): Gravitone's own job list is the state both see.

## Old permissions end (ADR NEXT-O)

- The `agent_grant` card carries `lease_id`, `label`, `tools`, `max_calls`, `minutes` and, with a file allowance, `file_bytes`. Signing sets the deadline to now plus the minutes, capped by the lease's own end, and writes it to disk before the answer.
- A restart ends every lease, so it sets the waiting grant cards aside. A lease that runs out does the same when its time passes, when the project's agents are listed, or at the signature, which then ends the card set aside and allows nothing. Revoking does it at once.

ADR NEXT-O: the minutes are a promise about what runs unattended after the person agrees, so they start at the agreement; the connection's end still bounds them. `tests/test_old_cards.py`.

## How it works

- `src/athena/agents/`:
  - `store.py`: leases (`agent_leases`), connect, list, revoke and sign, erased with the project and ended on start.
  - `ceiling.py`: the pure rule plus an atomic take.
  - `tools.py`: `card_status`, the notes, unattended calls and the file allowance.
  - `notes.py`.
  - `routes.py`: `/spaces/{id}/agents*` and `/spaces/{id}/agent-notes`.
- `mcp.py` keeps the lease's name, the host's name and its limits. `gate.py` prefixes an agent's cards. `peer/apps.py` carries `agent` to the offering computer's audit.
- Screens: the Agents panel of a project's own page in Lumen (`apps/desktop/src/lumen/places/project/Agents.tsx`, words in `agentWords.ts`; ADR 0099).

## Verified

- Tests:
  - `tests/test_agents_ceiling.py`, `test_agents_leases.py`, `test_agents_unattended.py` (eight calls at once against five allowed run five and file three), and `test_agents_peer.py`, which runs two daemons and checks the audit keeps the name beside the grant.
  - Desktop `lumen/places/places.test.tsx`: the tool names an agent is offered and the exact request body. The older screen's tests (every state at two widths, the config shown once, focus, banned words) went with it (ADR 0099); the Lumen panel's states are walked in the browser.
- **The seam** (`scripts/agents_seam.py`, 2026-11-04, 6/6): a real `claude -p` (2.1.318, haiku) on the built daemon with the config as shown. It covers:
  - the note;
  - one unattended call, then a card that says who asks;
  - `card_status` waiting;
  - revoke refusing the token.

## Open

- The seam's app is the repo's stdio test app. An agent on real Gravitone, on two computers, belongs to the two-computer owner run in [Apps](apps.md#open).
- Not yet seen in a running Tauri window.
- Notes per agent filter by name, which is unique among live agents.

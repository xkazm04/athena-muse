# Connected apps - let a desktop app reach Athena until you revoke it

Built 2026-12-21, without screens. Decision: [ADR 0068](../adr/0068-a-connected-app-reaches-athena-until-revoked.md), which amends [ADR 0027](../adr/0027-an-outside-agent-works-a-project-through-athena.md). An outside agent on a 4-hour lease is another thing: [Agents](agents.md).

## What it does

The person connects an app on this computer, such as Claude Desktop or ChatGPT, once. They name it, tick what it may do, choose its projects (or every one, now and later) and sign one card. It stays connected until they revoke it.

| Tool | What the app gets |
| --- | --- |
| `projects_list` | the projects it reaches: id, name, state |
| `cards_waiting` | what waits for a signature: id, project, the kind of thing; never what the card says |
| `routines_list` | routines: id, name, project, on or paused, how the last run went, the next one |
| `show_report` | a project's report, as the person shares it with outside hosts |
| `ask_athena` | a real answer from her about one project, whole, with the ids of any cards |
| `routine_run` | runs a routine that is on, and says how it went |
| `project_propose` | asks for a new project: a card the person signs |
| `card_status` | whether a card this app caused was signed |

Signing never leaves Athena's window. Revoking refuses the next call and stops what the app is asking.

## How it works

- **Routes** (behind the daemon's token): `GET` and `POST /links`, `DELETE /links/{id}`, `GET /links/{id}/config`. The `links` event says the list changed.
- **The settings.** `config` answers the JSON for Claude Desktop and the TOML for the Codex settings ChatGPT's desktop app shares. Both start the bridge by its full path and hold no secret. An upgrade of an installed Athena keeps that path; Athena installed into another folder has another, and the settings are pasted once more ([the installers](packaging.md)). The Codex one allows 600 s for a call, because Codex ends one after 60 s by default (docs, read 2026-12-21).
- **The bridge** (`athena-link --link <id>`, `src/athena/link_bridge.py`) speaks MCP over stdio. It reads the link's token from the operating system's seal and the port from `daemon.json`. With Athena closed it still lists its tools, and a call answers "Athena is not open". It carries on when Athena opens again on another port.
- **The door** (`POST /links/mcp`) checks the link's own token and reads the link again on every call.
- **A question** is a turn like any other: the project's engine, its spending limits, her tools. It is kept in the conversation under the app's name, not as the person's words. It is tainted from its start, writes no exchange to memory, and holds none of core's facts. No later turn of the person's, no draft and no other app's question reads it.
- **One question at a time**, and none while she is in a chat turn. This is also what keeps two apps from asking each other through her.
- **Limits** for each link: 20 questions an hour and 100 a day, 10 routine runs an hour, 5 cards waiting and 30 a day (chosen; the ADR says why).
- **Every answer says its words twice**, in the text and as `said` in the structured part. Codex and Claude Code give their model the structured part alone.
- **Code**, in `src/athena/links/`:
  - `offer.py`: the closed list of tools, read by the door and the bridge.
  - `store.py`: links, limits, the cards each caused.
  - `sealed.py`: the token at rest.
  - `asked.py`: one question while it runs.
  - `tools.py`, `door.py`, `config.py`, `routes.py`.

## Tests

- `tests/test_links_store.py`: the card's words, bodies that do not read, declining by three ways, revoking, a restart, where the token is not, the limits, erasing.
- `tests/test_links_door.py`: which token opens what, only the ticked tools, what each read holds back, refusals that tell nothing, words in both halves of every answer.
- `tests/test_links_ask.py`: whose words, taint, core left out, the loop guard, eight at once on one project, revoking in the middle, an engine that calls her tools itself, spending limits.
- `tests/test_links_bridge.py`: the real program over real pipes while Athena closes, opens on another port and revokes it.
- **The seam** (`scripts/links_seam.py`, 2026-12-21, 14/14): real `claude -p` (2.1.354, haiku) and `codex exec` (0.177.4), one model run each. It is not a gate.

## Open

- Settings' Connected apps page in Lumen adds, signs (in the trusted frame), shows the settings of and revokes a link ([lumen-settings.md](lumen-settings.md)). The conversation page shows an app's question under the app's name, and nothing more.
- Claude Desktop and ChatGPT themselves have not been connected (unverified). The seam runs the command-line programs with the same settings.
- How long Claude Desktop waits for a long answer is unverified.

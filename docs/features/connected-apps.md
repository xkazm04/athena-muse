# Connected apps - let a desktop app reach Athena until you revoke it

Built 2026-12-21, without screens. Decision: [ADR 0068](../adr/0068-a-connected-app-reaches-athena-until-revoked.md), which amends [ADR 0027](../adr/0027-an-outside-agent-works-a-project-through-athena.md). An outside agent on a 4-hour lease is another thing: [Agents](agents.md).

## What it does

The person connects an app on this computer, such as Claude Desktop or ChatGPT, once. They name it, tick what it may do, choose its projects (or every one, now and later) and sign one card. It stays connected until they revoke it.

| Tool | What the app gets |
| --- | --- |
| `projects_list` | the projects it reaches: id, name, state |
| `cards_waiting` | what waits for a signature: id, project, the kind of thing; never what the card says |
| `routines_list` | routines: id, name, project, on or paused, how the last run went, the next one |
| `show_report` | a project's report, all of it |
| `ask_athena` | a real answer from her about one project, whole, with the ids of any cards |
| `routine_run` | runs a routine that is on, and says how it went |
| `project_propose` | asks for a new project: a card the person signs |
| `card_status` | whether a card this app caused was signed |
| `devices_list` | the person's other computers: connected ones, and those on their private network that are not |
| `device_connect` | asks another computer to connect; the person approves on each of the two |
| `device_connect_status` | how far that has come, and what the person does next |
| `device_message` | an answer from Athena on a connected computer |
| `device_check` | what works between two connected computers, line by line |
| `project_show` | one project: folder, commands, agents, sandbox, what finished work does, its plan, its computers |
| `project_add` | a project from a git folder on this computer, at once |
| `project_configure` | how it is worked, what finished work does, its folder here, which computer is in charge |
| `project_plan` | priorities and goals added, changed, put first or taken out |
| `project_share`, `project_offers`, `project_take` | a project on another connected computer too |
| `work_settings` | how many projects at once and how hard this computer works |
| `project_page`, `project_page_put`, `project_page_back` | a project's page of its own: which stands, another one, an earlier one again ([its page](project-pages.md)) |
| `setup_show`, `setup_change` | what she thinks with, how she hears and speaks, who draws: read, and changed |

Signing never leaves Athena's window. Revoking refuses the next call and stops what the app is asking.

## Whole projects

[ADR 0231](../adr/0231-an-app-looks-after-projects-on-one-signature.md), `src/athena/links/projects.py`. The card of the connection
says what the eight tools allow; after it they act at once, and each change leaves a receipt with the app's name. They call
what the window's routes call and are refused the same.

- **Adding** reads the folder by rule (no model): the checks its files declare, the setup of its lockfiles, the agents installed
  that have a sandbox. A folder the person is setting up in the window is left to them.
- **`sandbox`** is `always`, `where_possible` (an agent without one may work without) or `never`. **`finished_work`** is `waits`,
  `goes_in` or `goes_in_and_sent`, for the branch the folder has open and that branch's own address. When it cannot, the rest
  is saved and the answer says why.
- **`model`** is the first agent's (`opus`, `sonnet`), and she thinks with it in that project too. Without one it is the agent's usual one.
- **`second_reader`** (`codex`, `claude_code`, `nobody`) with `second_reader_model` reads each finished piece and builds nothing ([ADR 0235](../adr/0235-a-project-names-who-reads-and-who-builds.md)).
- **`mends`**: she has what a second reader holds mended by herself ([ADR 0239](../adr/0239-what-the-reader-holds-is-mended-without-the-person.md)).
- **`may_run`**: what an agent without a sandbox may run besides the checks, `[{"command": "npm run brief", "further_arguments": true, "when": "before you
  change a file"}]`. A command that could run anything is refused and the answer says why; the receipt names the list ([ADR 0241](../adr/0241-what-an-agent-may-run-besides-the-checks.md)).
- **`project_show`** names the last six runs too: what each came to, which checks failed, why one waits or failed, and what a reader
  still holds against it or against the pieces it goes in with, and whether it needs the person (`needs_you`) ([ADR 0236](../adr/0236-what-a-later-piece-mended-goes-in-as-one.md)).
- **`work_settings`** also sets `run_sent_back`: how often what a second reader finds goes back to an agent.
- **On two computers:** `project_share` here, `project_take` there with the folder's path there. The path may differ; the
  repository may not. Commands and agents come along, the two consents do not.
- **From the command line:** `athena-apps` (`src/athena/links/cli.py`) with `ask`, `status`, `setup`, `call` and `page`, and the skill
  `/projects`. `call` uses the connection's own key, never the window's.

## Setting her up

[ADR 0242](../adr/0242-an-app-sets-athena-up-on-one-signature.md), `src/athena/links/herself.py`. What the first meeting asks about her engine, her
voice and her pictures, without the window. On an app signed for it, for every project.

- **`setup_show`** says what she thinks with and whether that is simulated, which engines and drawers could be chosen here and what each
  lacks, and which voice files are missing with their size. `models_of` names one engine's models.
- **`setup_change`** takes any of `engine`, `model`, `try_first`, `hear`, `speak`, `voice`, `speed`, `says`, `download`, `draws`. All of it is changed or
  nothing is, and what is left out stays. An engine named without a model runs its usual one.
- **`try_first`** sends the setup's fixed message before anything is written. It counts as a question.
- **`download`** fetches what `on_device` needs (149 MB to hear, about 357 MB to speak). It goes on after the answer; `setup_show` says how far it is.
- **Not through a tool:** keys, signing in to Claude Code or Codex, spending limits, local-only, a project's hold on a switch.
- From Claude Code: the skill `/set-up`.

## The person's other computers

An app may ask to connect another computer, and never approve one (ADR 0202). The five tools are ticked and signed
like the rest; a link signed before them does not gain them. No tool, and no command of `athena-devices`, leads to a
yes (`tests/test_devices_cli.py`, `tests/test_links_devices.py`).

- **A message is the app's there too** (ADR 0068). It travels with the link's name (`app` on `POST /peer/message`), and the
  other computer runs it as a turn a connected app asked for: stored under role `app` as `Claude on Desk`, tainted from its
  start, in no memory, its cards counted against the same limits. She answers without her memory and without the person's
  conversation, and can only ask to keep a fact, which waits for the person there. An Athena too old for that is sent
  nothing. The window's own message box sends no name: those are the person's words.
- **`device_message` needs a link for every project**, because that turn is outside any project. The other four show no more
  than names and states.
- `device_message` and `device_check` count as questions.

### From Claude Code

`/connect` (`.claude/skills/connect/SKILL.md`) connects two computers from one request: it starts Athena when she is closed,
names what is missing, asks, waits, checks, and tells the person what to approve and where. `scripts/connect.py` finds the
running Athena for it. The rest is the command line, for the data folder of a running Athena:

```bash
uv run athena-devices --data <folder> status
uv run athena-devices --data <folder> connect --to <name or address>   # --to only with several computers
uv run athena-devices --data <folder> wait --seconds 60
uv run athena-devices --data <folder> check <name>
uv run athena-devices --data <folder> stop
```

Each takes `--json`. Exit 0 done, 1 refused, ended without a connection or a line that does not work, 2 Athena not reached,
3 waiting for a person or for the other computer.

### The check

`POST /devices/{peer_id}/check` (`src/athena/peer/check.py`) tries seven things and says of each `works`, `failed` or
`not_ready`. What was never allowed is `not_ready`.

| Line | How it is tried |
| --- | --- |
| `hello_out`, `hello_back` | the other computer answers this one; it reached this one in the last 3 minutes, or does within 40 s |
| `build` | both speak the same `wire`; two versions that differ and understand each other still work, with a note |
| `memory` | a marked line is remembered here, read back from there, forgotten here, and gone there |
| `message` | the other Athena answers one question. It costs a small turn there, and stays in her conversation as the check's own question, in no memory |
| `apps` | the other computer lists an app it offers |
| `work` | it would take work on a project both have. Nothing is started |

For the `memory` line the other computer is asked to look at once (`POST /peer/brain/look`: one look waits per computer, and
passes never overlap). A reason has its `reason_code` beside it (`devices.check.*` in `src/athena/codes/devices.py`). However the
check ends, the line is forgotten here, and the other computer forgets it at its next look; one left by an Athena that was
ended goes at the next check. Like everything forgotten, it lies in the trash of both for a day.

## How it works

- **Routes** (behind the daemon's token): `GET` and `POST /links`, `DELETE /links/{id}`, `GET /links/{id}/config`. The `links` event says the list changed.
- **The settings.** `config` answers the JSON for Claude Desktop and the TOML for the Codex settings ChatGPT's desktop app shares. For Claude Code it answers one `claude mcp add` command for PowerShell, for every folder of the person's (`--scope user`). All start the bridge by its full path and hold no secret. An upgrade of an installed Athena keeps that path; Athena installed into another folder has another, and the settings are pasted once more ([the installers](packaging.md)). The Codex one allows 600 s for a call, because Codex ends one after 60 s by default (docs, read 2026-12-21).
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
  - `herself.py`: how she is set up.
  - `tools.py`, `door.py`, `config.py`, `routes.py`.

## Tests

- `tests/test_links_store.py`: the card's words, bodies that do not read, declining by three ways, revoking, a restart, where the token is not, the limits, erasing.
- `tests/test_links_door.py`: which token opens what, only the ticked tools, what each read holds back, refusals that tell nothing, words in both halves of every answer.
- `tests/test_links_ask.py`: whose words, taint, core left out, the loop guard, eight at once on one project, revoking in the middle, an engine that calls her tools itself, spending limits.
- `tests/test_links_devices.py`: asking for a computer, older links and links for certain projects, whose words a message
  is there and what it cannot read, and that no tool approves.
- `tests/test_devices_cli.py`, `tests/test_peer_check.py`: the command line, and the check between two whole Athenas on one
  computer, broken off in the middle too.
- `tests/test_links_projects.py`: a folder that becomes a project, each setting, the word for finished work, the plan, who may,
  two computers with two paths, the command line.
- `tests/test_links_herself.py`: set up whole in one call, what one wrong thing keeps out, a try that fails, signed out, local-only, a hold, the
  limit, and that no key is shown.
- `tests/test_links_front.py`: a project's page put, read and taken back, and what is refused.
- `tests/test_links_bridge.py`: the real program over real pipes while Athena closes, opens on another port and revokes it.
- **The seam** (`scripts/links_seam.py`, 2026-12-21, 14/14): real `claude -p` (2.1.354, haiku) and `codex exec` (0.177.4), one model run each. It is not a gate.

## Open

- Connecting, the check and `/connect` have not run on two real computers.
- Settings' Connected apps page in Lumen adds, signs (in the trusted frame), shows the settings of and revokes a link ([lumen-settings.md](lumen-settings.md)). The conversation page shows an app's question under the app's name, and nothing more.
- Claude Desktop and ChatGPT themselves have not been connected (unverified). The seam runs the command-line programs with the same settings.
- How long Claude Desktop waits for a long answer is unverified.

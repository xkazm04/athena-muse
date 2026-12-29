# Swarms: many agents on one goal, Athena decides

Designed and built 28 December 2026: [how it works](../../features/swarms.md). ADRs 0182, 0190 and 0192 to 0194. The person signs one plan; several contained agents work on it, here
and on paired computers; Athena judges, joins and replans within what was signed; the person gets chapters.

## What the owner chose

| Question | Choice | Turned down |
|---|---|---|
| Abilities | Pieces side by side, yardstick first, several attempts with the best kept, wide research | |
| Signing | The plan first, chapters at the end | Every piece signed; Athena merges by herself |
| When | Before the yardstick is written, so one signature is enough for a night | After it; a switch |
| Her freedom | Split or repeat, drop, add a piece, correct the yardstick | |
| Computers | One and several in this round, tested with two daemons on one computer | One first |
| Safety | Codex's sandbox | Several agents without one; a computer set aside |
| Screens | Working screens from today's parts; the look later | Three looks; none |
| First target | This repository | A small app; a new app |

## Rules

1. **Only contained agents.** Codex in its `mxc` sandbox with a profile of Athena's: writing in the copy and the
   package store, no network after setup, and no reading of Athena's data, keys, sign-ins or the person's
   other named folders. Where that cannot run, no swarm starts and she says why. She never falls back to a
   weaker mode. Claude Code builds in no swarm on Windows; it can think for her (planning and review are calls without tools).
2. **A worker's "done" counts for nothing.** She puts the yardstick's files back as they were, runs the checks
   herself in a fresh contained process, then has the change reviewed by a call that sees the goal and the
   diff, never the worker's words. The reviewer is the project's own engine: another model family would see the
   project's work without the person having chosen it (ADRs 0032, 0135). So it can share a blind spot with the worker.
3. **A check must fail first.** The yardstick's tests run on the start commit. One that passes there, or runs no
   test, is written again; after `swarm_tries` she asks. Correcting it later is done by an agent that builds
   nothing in this swarm, and every correction stands in the report with its before and after.
4. **One area, one worker.** Two pieces whose areas overlap never work at once. A change outside a piece's area
   is not joined; she widens the area when nobody else holds it, or sends the piece back.
5. **One hand joins.** Only she commits, on a branch of the swarm's. Each join is tested before the next piece
   starts from it.
6. **Three limits.** Workers at once (gives back), tokens and tries for the whole swarm (never give back,
   reserved before a start), and the plan's own line (`limit_stop_pct`, read freshly before each start).
   When one is reached nothing new starts, what is joined is handed over, and the rest is named.
7. **The person's branch moves only by signature.**

## Chapters

A chapter is an ordinary finished run in the line of [ADR 0102](../../adr/0102-each-run-starts-from-the-finished-work-that-waits.md):
its own branch, its own card, built on the one before. Signing, leaving out, lifting and checking again are
used as they are. That ADR turned down one yes to a pile nobody reads; here the pile is two to six chapters,
each readable and each refusable. At the end she lays the joined pieces out chapter by chapter. Chapters that
cannot be told apart become one. The last chapter's files must equal the tested branch, by the tree's id, and
each chapter's own state is checked too. The goal is done when its last chapter is decided.

## Another computer

- A new device grant, `work`. Pairings made before it are paired again.
- The other computer adopts the same repository (same first commit) and its owner agrees **there**: which device
  may send work, how many workers. Its own roadmap supplies setup and checks. It receives only the piece's
  words, the test files and commits, as a git bundle over the private connection ([ADR 0026](../../adr/0026-apps-are-offered-across-paired-devices.md), point 1).
  Always contained.
- An order has an id, so sending it twice starts it once. Silence for `swarm_lost_minutes` makes a try `lost`
  and its piece free again; a result that comes later is used only if the piece is still open.
- What comes back is checked here like any other work. Friends' computers take no work (ADR 0066).

One account's computers share one plan: a second computer adds speed and memory, not tokens.

## Research

For a project without a folder a piece is a question. A contained Codex agent in an empty folder searches
through its provider and answers with claims, each with an address and the exact words. Its yardstick is
decidable: Athena reads the page herself and looks for the words. A claim whose words are not there is not
kept. What stands becomes `finding` records marked as from the web; a chapter shows them with a short text written from them
alone.

## Wire

`contracts/swarms.py`. A missing value is omitted, never null.

- `Swarm`: `id`, `space_id`, `goal`, `status`, `pieces`, `chapters`, `limits`, `used`, `devices`, `test_with`,
  `decisions`, `created`; not always `signed`, `ended`, `question`, `reason_code`
- `SwarmStatus`: `drafting` `to_sign` `working` `asking` `paused` `finishing` `handed_over` `stopped` `failed`
- `SwarmPiece`: `id`, `kind` (`yardstick` `build` `look_up`), `title`, `done_when`, `area`, `after`, `attempts`,
  `chapter`, `status` (`waiting` `working` `judging` `joined` `dropped` `asking`), `tries`
- `SwarmTry`: `id`, `agent`, `status` (`starting` `working` `checking` `passed` `failed` `lost` `stopped`),
  `started`; not always `device` (omitted: this computer), `ended`, `used`, `checks`, `review`
- `SwarmReview`: `verdict` (`accept` `again` `unsure`), `remarks`. `unsure` is never a pass.
- `SwarmDecision`: `at`, `what` (`split` `repeat` `drop` `add` `yardstick`), `piece`, `why`
- `SwarmLimits`: `tokens_max`, `minutes_max`, `tries_max`, `workers`
- Window: `POST` and `GET /spaces/{id}/swarms`, `POST /swarms/{id}` (change the plan), `/sign`, `/stop`,
  `/answer`; `GET` and `POST /spaces/{id}/helping`
- Devices: `GET /peer/work` (`WorkOffer`), `POST /peer/work` (`WorkOrder`), `GET /peer/work/{job}` (`WorkState`),
  `GET /peer/work/{job}/result`, `POST /peer/work/{job}/stop`
- Settings: `swarm_workers` 3 (1 to 8), `swarm_tries` 3, `swarm_tokens_max` 20 million, `swarm_minutes_max` 480,
  `swarm_lost_minutes` 10. The defaults are guesses until the first real swarm.

`test_with` holds the signed way to run one test file (`uv run pytest -q {files}`). An agent names files,
never commands.

## Measured

Codex's sandbox, 28 December 2026, codex-cli 0.177.4 on Windows, once per line:

| | mxc with a profile | elevated | unelevated |
|---|---|---|---|
| Write outside the copy | no | no | the home folder: no; elsewhere not tried |
| Read a named private folder | no | not tried | not supported (vendor's docs) |
| Reach a server on this computer | no | **yes** | **yes** |
| Reach the internet | no | no | **yes** |

A run's contained path uses `unelevated` today, so this changes it for ordinary runs too. In `mxc` a real Codex run,
`uv sync` (17 s), `pnpm install` without links (7 s), the type check, the linter, 216 desktop tests and 74
Python tests passed. The whole test suite has not run there.

### A real swarm against one agent

28 December 2026, on a clone of this repository, on one ChatGPT plan, every agent and the reader on Codex. The goal
was the same in each run: five new modules that carry a project's files in an export, read it back, compare two, show
one as a page, and a command line for them, from one page of description in the repository. 49 tests were written before
any run and shown to none.

| | One agent | Swarm, first | Swarm, from the start on corrected code |
|---|---|---|---|
| Time | **8 min** | 37 min | 26 min |
| Tokens | **1.0 million** | 9.1 million | 7.8 million |
| Hidden tests passed | **49 of 49** | 46 of 49 | 8 of 49 |
| Not done | nothing | the command line | the export, reading back, the command line |
| Ended by | itself | its 30 tries | its 8 million tokens |

The first swarm was stopped once and went on after its reader had been corrected, so its numbers mix two versions.
One run each: this shows a direction, not a rate.

**One agent was better at this size in everything that was counted.** Its five modules, some 500 lines, fit into
one sitting. A swarm reads the repository anew for every piece, writes tests in one piece and passes them in another, and
has each of them read once more.

**What the swarm had that one agent had not:** its reader found faults the tests had not looked for, such as a file
that is swapped for a link while it is read. Three of them were tried afterwards on the first swarm's work and on the
one agent's: `NaN` taken for JSON, a packed file that unpacks past the limit, and two files whose names become one. The
swarm's held for all three; the agent's took `NaN` and held for the other two. So the gain was small here too.

**Where the tokens went:** into work sent back. The reader names a real but rarer case every time it looks. In the last
run the part that writes the export passed its tests three times, was sent back three times, and was dropped at the
limit. That is why any piece is now sent back twice at most and goes in the third time with what is still said
against it on the card that is signed. **No real swarm has run with this last rule**; only tests have.

What follows from it:

- The planner says in the plan when one agent would do, and the window shows it where the person signs.
- A swarm is not for a goal like this one. Where it does pay is not shown yet: a goal that one agent cannot hold, or
  parts that are each large. That is the next thing to measure, before anything is added to it.
- Research is another matter. A question was answered with four findings, each with its page and words, in under a
  minute for 117,000 tokens.

## Packages

| | What | Proof |
|---|---|---|
| 0 | Contract, stubs that compile, settings, decision records | every gate |
| 1 | The sandbox, and one contained try from brief to checked commit | probes that must be refused: daemon, internet, a private file, the shared git folder |
| 2 | Plan, yardstick, dispatch, judging, joining, replanning, chapters, restart | fake agents; every order of ends, stops and crashes walked |
| 3 | Work on a paired computer | two daemons; gone mid-piece, sent twice, late answer, revoked |
| 4 | Screens: plan, live pieces with tokens, Stop, her decisions, helping computers | pictures in both languages |
| 5 | Research | a claim with made-up words is refused |
| 6 | A real swarm on this repository | the same goal once with one agent: tokens, time, what was accepted |

1 to 4 are built side by side on the stubs, 5 after 2.

## Not in this round

Agents without a sandbox, Claude Code as a builder, two swarms at once on one computer, friends' computers,
agents that talk to each other, model keys billed by use, the final look, and the run on two real computers.

## Risks

- A swarm may cost more than it brings. On the goal it was measured with it did ([above](#a-real-swarm-against-one-agent)).
- `mxc` is new and its profiles are called beta by their maker. The refusal probes run before each swarm.
- One provider's plan carries all building.
- Everything an agent may read in the copy goes to its provider, as with one run today.

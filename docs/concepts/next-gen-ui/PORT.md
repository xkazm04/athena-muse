# Porting Lumen into the desktop app

Plan · 21 Dec 2026 · the [prototype](lumen/index.html) and its [spec](DESIGN.md) are the reference;
the [framework](FRAMEWORK.md) and the [50 golden paths](golden/index.html) are the test set.

The goal is the prototype's experience in `apps/desktop`, on live data where the daemon already
serves it, with the backend built where it does not, and anything still out of reach shown as
planned and labelled, as the prototype does.

## Where things stood (21 Dec 2026)

- **Frontend.** `apps/desktop/src/main/lumen/` holds an early port of one project's Use phase
  (Relay), fully mocked, about 2,600 of the prototype's 13,000 to 14,000 lines. It takes over the
  window before boot (`main/App.tsx`), so it has no daemon, no event stream and no stores. It
  scales a 900 px stage; the prototype now uses 860 px and a `narrow` class.
- **Design layer.** The app has a real token layer (`theme/tokens.css`) with gates: font sizes
  through tokens, nothing under 12 px, a reduced-motion block per sheet, no hex outside tokens.
  The early port's `lumen.css` is a second, ungated system (literal px, 10.5 px labels, 64 hex
  colours, night only).
- **Backend.** The daemon serves 146 routes; the desktop client wraps 85. About 45 built routes
  have no client function: project engine, local-only, manner, memory edit and restore, spend,
  phase, review, retention, pending, receipts, rules, record history, report versions and
  rollback, leases, replay, twin rules, export, status and the people routes.
- **Not built in the backend.** A general project build-up (today's interview shapes a chore);
  an OpenAI provider and plan sign-in; a global monthly cap; separate writing and talking tone;
  voice; chat channels for twins (Slack, WhatsApp) and Outlook; an outcome view; Reuse; events
  for twins, receipts, spend and memory; any locale or right-to-left support.

## Progress (22 Dec 2026)

Every track of waves 0 to 2, the polish and the parity walk are merged into `port/integration`; nothing
is on `main` or pushed. Every
page of the main window is Lumen, and the older frame's code is gone.

| Track | Merged | What it left open |
|---|---|---|
| contract, shell | wave 0 | none |
| buildup-engine, channels, develop, use, buildup-stage, setup | wave 1 (4ef184b to c512c34) | channels untried on real accounts (connectors are not the priority) |
| settings, twins, voice, showcase, places | 98dee99, 452dc3b, 3841e09, 4f01b7a, e6dba6f | real voice models, a real ChatGPT conversation and the microphone prompt in the app not tried; `twin_seam.py` still drives the retired twin page |
| retire | ddbe9b6 | the deleted views' behaviour guarded again (166 tests); the behaviour no longer offered is listed in [lumen-places](../../features/lumen-places.md) |
| golden | 971cffb | 50 of 50 golden paths walk; Use draws a built-up project as its signed blueprint, but no panel shows a figure yet (decision 1 below); the real-engine run is built and untried |
| locale | 70e0eb0 | 3,551 of 3,551 keys in Arabic, a labelled draft waiting for a native speaker; the daemon's own words stay English (decision 2) |
| polish | af5063b | 12 of the shell's parity items fixed and one already fixed: an address that opens a panel, Tab from the bar, a panel body that keeps its state, her finished reply resting whole in the dock, the lens caption inside the window, two-line signature titles, named dots, one voice store |
| parity | c3078df | 71 scenes walked at 4 sizes beside the prototype, with keyboard, reduced motion, Pearl and Arabic; 4 fixes; 12 differences left for the owner ([lumen-parity](../../features/lumen-parity.md)) |

Measured on c3078df's tree (the parity track's last commit has the same one): 3,200 Python tests and
1,059 desktop tests pass, with every gate in [Gates for every track](#gates-for-every-track) green.

**The owner's answers (22 Dec 2026, second round)**, each built in its own track from b15baa0:

1. **Figures in panels: approved.** A report part can fill a named blueprint tile, and the report gains
   kinds for a graph, a gauge, an evidence matrix, a map and a gallery. A contract change (track
   `figures`).
2. **The daemon's own words: codes.** The daemon sends a code with its values, and the window words it
   through the catalog, in English and Arabic alike. A contract change (track `codes`).
3. **No target for the distribution for now.** Nothing is hard-coded; a reference line is drawn only
   from the part's own data.
4. **Her voice lines differ from her text.** What she says aloud is shorter and more direct than what
   she writes, worded by the talking tone the setup keeps, as her text is by the writing tone. The setup
   reads her voice lines once speaking is on (track `voicelines`).
5. **The showcase stays in dev mode only.** The rest is undecided while the system of project design is
   not final.
6. **Reply placement: approved as built.** The finished reply rests in the dock's first cell; the header
   island may cover the head while open.
7. **The parity walk's differences: approved**, built as the prototype has them: each project's tint,
   the stage head's accented key word, a structured body shown as its fields, the setup at 768 px tall,
   Develop's lens at the headline's end, Develop's memory as her decisions with switches, and the
   intake's own question first (track `differences`). The setup at 1920 keeps its type sizes.
8. **The golden paths** are listed for the owner to shortlist a smaller sample and adjust the scenarios
   before any more golden work.

**Built from the second round** (all merged into `port/integration`, last at c41e5f3; 3,292 Python and 1,125
desktop tests pass on the figures track's tree, which the merge keeps whole):

| Track | Merged | What it left open |
|---|---|---|
| voicelines | after ec0907b | the wording of the 47 setup voice lines; whether the setup shows "Said in short" |
| differences | af6ceb7 | Pearl's tint at 4.86:1 against Lumen's 7:1; the conversation as one switch, cards and rules locked; golden paths have no short question names or title key words |
| codes | 5093dcc, b0662fe | English dates now read as the window writes them ("Mar 1, 2026"); still English under Arabic: tool lines in her reply, pending items, other card writers, a generic card's argument names |
| figures | c41e5f3 | levers as switches with their effect (the daemon does not re-run the forecast per lever), agents as live cards, a node's points left; golden paths' tiles wait for sample records after the shortlist |

Every Arabic line the round added is a draft for the native review.

**ADRs to number when the port reaches `main`** (the 0080 to 0099 range is used up): Settings as a Lumen
place, a try previewed first, no erase-everything, people limited until phase 2
([lumen-settings](../../features/lumen-settings.md)); the twins' channels route and the twins stage
([lumen-twins](../../features/lumen-twins.md)); a built-up project's Use is its signed blueprint
([golden-walks](../../features/golden-walks.md)).

## Need lifecycle (22 Dec 2026)

[LIFECYCLE.md](LIFECYCLE.md) built by four tracks (once, standing, openwork, runs), a walk across all four
and a review for anything that runs or merges without the person. Feature pages:
[needs](../../features/needs.md), [static projects](../../features/standing.md),
[open-ended work](../../features/open-work.md). Every `ADR NEXT-*` in those pages and in
[buildup](../../features/buildup.md) is numbered when it reaches `main`; the letters repeat across pages.

**Real-engine round (22 Dec, evening).** Twelve golden paths, three plain asks and an adopted clone of this
repository played on Claude Code (Sonnet), in two lanes merged as b6de6b6 and 21649ce. A real model wrote
structure as markdown, so needs gained table, checklist and timeline parts (drawn in 11 of 11 answers on four
paths, 2 of 9 before); onboarding drafts goals from the answers and the planning documents; any open-ended
project gets a roadmap, a folder or not; a chat can mark a goal done, with undo. One real Claude Code run in a
throwaway repository passed after the review's fixes.

**Not tried:** the other kept golden paths; a real website for a schedule; the Codex sandbox; a real Task
Scheduler entry; a night of runs; macOS and Linux; any agent run on this repository.

**Open for the owner**

- An unsandboxed run has the person's rights: it can read the daemon's token and approve its own merge.
  Only the sandbox closes this.
- While setup and checks run, a change the person makes to the repository's git config or hooks is undone.
- Stopping a run discards its work. Only a git repository's top folder with a commit can be adopted.
- Kept needs get no default routines. A one-off that lasts weeks is offered as static.
- The home box starts a need; only its "What do you know about me?" prompt asks core memory.
- With a cloud engine, what she reads of an adopted folder is sent after a notice, with no separate confirm.
- Write first or draw first: her first words wait for the asks and parts she sets before writing (streaming
  changed nothing). Onboarding's approach options are fixed. A redraw keeps renamed lines as records.

## Reply threads, a look per situation, and composition (23 Dec 2026)

**Round 1.** A reply runs in three threads: her words, the page's outline, its parts (ADR NEXT-e in
[needs](../../features/needs.md)). On eight need turns on Sonnet her first words came at a median 3.8 s
instead of 18.9 s. A page wears one core look tuned on six axes by a preset Athena picks (ADR NEXT-a in
[lumen](../../features/lumen.md)), with part variants. Six gaps the shots showed were fixed, among them a
turn the window left running on and kept (ADR NEXT-f).

**Round 2,** from the owner's wedding and flat-sale notes ([COMPOSITION.md](COMPOSITION.md)):
- questions first in a centred decision panel, keeping asked there (ADR NEXT-m);
- costs on checklist lines and a layer under each item, with pictures and public pages read read-only
  (ADR NEXT-g);
- the overview drawn as a fourth thread, and a look that may carry its palette (ADR NEXT-n).

Played end to end on Sonnet, and seams fixed. Claude Code tells the model the signed-in account's email,
its folder and the system. Every system file now says those are not the person's (ADR 0006, item 6):
without that note, a wedding naming no country was put in Czechia 2 times of 2.

**Not tried:** generated pictures (no generator set), keeping as open-ended, threads in a kept project,
the new strings in Arabic beyond drafts.

**Open for the owner:**
- which picture generator, and its budget;
- a home place in Settings, or ask each time;
- when keeping is asked;
- searches in English;
- threads for kept projects (the flat's steps to sell);
- plan to the day as a project component;
- "Not now" stored;
- the panel's title over a plain answer.
The letters NEXT-a, e to g, m and n are this session's; NEXT-b to d and h to k are other rounds'.

## The UI night (23 to 24 Dec 2026)

The owner found the wedding and flat pages unusable: blueprint parts that did not fit, values styled three
ways, cards in cards, a crowded decision panel, a dashboard spent on an empty line. Fifteen requests were
played on Sonnet and shot at three sizes, then fixed round by round. An independent critic graded each shot
against one lens, with no sight of the builder's grades. Its pass counts (level 3, no disqualifier) were:

| Round | Pass |
| --- | --- |
| batch 1 | 3 of 32 |
| b2 | 17 of 52 |
| b3 | 27 of 62 |
| b4 | 34 of 62 |
| a fresh run of all fifteen | 27 of 81 |
| end, fresh content | 28 of 57 |
| end, the b4 passes re-shot on the final build | 27 of 33 |

The regression check caught a layout rule that lost 18 of the 33 earlier passes, and the rule was fixed.
In the end pass, D1 and D3 are left only in four opened views.

What the night taught is in [COMPOSING.md](COMPOSING.md): the model chooses, the layout places, and every
figure is the data's. One layout rule lays out a need's page from each part's measured size, in
`needs/compose.ts` with its tests, and its constants live in `theme/layout.ts`. The play scripts and shots
were one-time and stay outside the tree.

**Left:**
- splits by content height at 1366 px (1 of 12 composed pages passes there on fresh content);
- opened views without a nested scroller;
- the answer as the primary part on the flat, the job ad and the survey;
- prompt figures the page cannot compute (nights, documents, minutes);
- the panel's title over a need with questions.

**Round 3** (facts remembered, generated pictures, skipping questions, kept-project threads) was designed
from the owner's answers and its contract built on `port/r3-contract`. It was parked for the night because
it edits the same files, and resumes after the owner's word.

## Principles

1. **One shell.** Lumen runs inside the booted app, on the stores and the event stream. The old
   shell stays reachable from the bar until every page it holds has a home, then retires with an
   ADR, and the Lumen button goes.
2. **Behaviour is the spec, the CSS is a reference.** Port the rules in DESIGN.md as components
   and tests; do not copy the prototype's stylesheets.
3. **Tokens first.** One token layer. Lumen, Pearl and Dune are palettes over it, chosen through
   the contract's `Look`. The 12 px floor and the motion rules keep their gates, extended to every
   Lumen sheet.
4. **Text that does not fit is a component rule:** whole items step aside, the full text goes to
   the tooltip and reads whole at L1. No layout is tuned to fixture copy.
5. **Failure is designed.** Every panel has loading, empty, error with retry, and partial states.
   The prototype had none of these.
6. **Live, built, or planned.** Each control is wired to a route, backed by a route this port
   builds, or shown as planned with its reason. Simulated means labelled.
7. **Contracts first.** Wave 0 commits the wire contract and compilable stubs before the parallel
   tracks start (AGENTS.md).
8. **Responsive, not scaled.** The stage keeps the prototype's arrangement and proportions but is
   laid out with grids and container queries, never `transform: scale`. Text never reads under
   12 px. The window's minimum becomes 1280 × 720.
9. **Every string through one function, every edge logical.** Copy goes through the locale layer
   from the first commit, and sheets use logical properties (`inline-start`, not `left`), so
   Arabic and right-to-left need no second pass over each component.

## Owner's decisions (21 Dec 2026)

- Parallel tracks in worktrees, committed on `port/*` branches; nothing to `main` or GitHub
  without the owner's word.
- Responsive layout with a 12 px floor, not the prototype's scaled stage.
- In scope beyond the journey: OpenAI (plan and key), voice on this computer (Kokoro to speak,
  Whisper to hear, hold-to-talk), chat twin channels (Slack, WhatsApp) and Outlook, and Arabic
  across the app with a right-to-left layout.
- The five projects stay as a labelled, simulated showcase.
- ADR numbers 0080 to 0099 are reserved for this port, so parallel work elsewhere does not
  collide.

## Owner's decisions (22 Dec 2026)

- A Reuse playbook has its own name, given when it is saved; erasing the project it came from leaves
  that name as it is. For now.
- Her replies keep all three placements (Floating, Header, Corner) in the desktop app, switchable at
  any time.
- No native Arabic speaker is available during the port: the Arabic ships as a draft, labelled so
  where the language is chosen.
- Real-account runs (Outlook, Slack, a WhatsApp export, on-device voice models) happen in a later
  session. The priority after the port is the design of projects and testing the golden paths, not
  the communication connectors.

## Waves

Each track works in its own worktree on a `port/<track>` branch made from `port/integration`. A
track merges into `port/integration` once its gates pass and its review is done. Nothing reaches
`main` or GitHub without the owner's word. One commit per feature, with its tests and doc line.

### Wave 0: foundation (two tracks, in parallel)

| Track | Scope | Done when |
|---|---|---|
| **contract** | Client functions in `api.ts` for every built route the port uses. New contract types and stubbed routes for what wave 1 builds: the build-up session, the outcome, Reuse, a global monthly cap, writing and talking tone, `Look.palette` (lumen, pearl, dune), the OpenAI provider and engines, and events for twins, receipts, spend and memory. ADRs for each decision. | Parity test green; stubs answer 501 with a reason; pytest and the desktop gates green |
| **shell** | The token layer and palettes (Geist, Instrument Serif, Noto Kufi Arabic); gates extended to Lumen sheets. The locale layer (`t()`, English catalog, `dir` on the root) and a gate for logical properties. A responsive stage with a 1280 × 720 minimum window. The Lumen shell inside `Shell`: bar (projects, phase stepper, chips for Setup, Blueprint, Replies, Look and Simulated), the stage with layers (L0, L1, L2, breadcrumb, Escape steps back), the lens and caption, the three reply placements, the dock with the question box, and the signature sheet bound to `/cards` and `/decisions`. One keyboard owner for B, U, D, Escape and `/`. Address `#p/<id>/<phase>`. | A project opens in the Lumen shell on live data; the old shell is still reachable; desktop gates green |

### Wave 1: the journey (parallel tracks)

| Track | Scope | Backend |
|---|---|---|
| **setup** | The first run as a blueprint and one question at a time, center layout: engine (Anthropic and OpenAI, plan or key; local shown as planned), tone (writing dials, talking choice), twin per channel with the mirror, summary with Revisit later. Pearl and Dune with Arabic beside the English. Replaces `FirstRun.tsx`. | Wires settings, keys, probe, engine choice, local-only, manner, twins and connectors; builds the global cap and the tone split |
| **buildup-engine** | The general project build-up in the daemon: profile, budget, question modules, the question kinds, suggestions with reasons, locks with rules, Decide for me, Not sure yet, your own words, Decide the rest, pruning on change, the blueprint model with archetypes, Athena's picture, one read-only access signature that creates the project and its workspace spec. The model writes the questions under a strict schema; the scripted engine replays the golden paths. | New; extends `drafts/` |
| **buildup-stage** | The journey on the stage: the question card and its kinds, the five intakes (interview, pick, calibrate, sort, place), the blueprint archetypes with the reflow and hover previews, B, the Then list, the counts, the signature, and the blueprint turning into the workspace in place. | Consumes buildup-engine through the wave 0 contract |
| **use** | The workspace: the report's blocks as Lumen panels with L0, L1 and L2; new block kinds for ranges, distributions and error costs; the record inspector (`/records/{id}/history`); pending, receipts, rules, versions and rollback; Athena's turns streamed into the reply placements, with what she recalled and "not this one"; pin a part; point and ask. | Wires the report, records and turn routes; small additions where a block needs data |
| **develop** | After delivery: phase, the outcome with its receipts, grow, reuse or close with a suggestion, What I'll remember (`/review`), retention on close, one signature. | Builds the outcome route and Reuse (a playbook without personal data); grow reuses buildup-engine for "only what changed" |
| **engines** | The OpenAI provider (key engine and the Codex CLI for a plan), plan sign-in status for both providers, candidate probe before choosing, model lists. | New |
| **voice** | On this computer: Kokoro voices to speak, Whisper to hear, the system speech service as the cloud option, hold-to-talk. Models download only when the person asks, with the size stated; tests run on fakes. | New, as an optional extra |
| **channels** | Twin channels: Slack and WhatsApp for chat, Outlook beside Gmail for email, each on the person's own app or client like Gmail. Built and tested against fakes; a real-account run waits for the owner. | New |

### Wave 2: finish

| Track | Scope |
|---|---|
| **showcase** | The five projects as a labelled, simulated showcase running on the same components and a scripted engine, for demos. |
| **settings** | Every Settings item inside Lumen, live: engines, the monthly cap, look and language, tone, voice rows, connected accounts and apps, devices, people, costs, the data folder. |
| **places** | Home, projects, core and memory, her place, chores, the old onboarding redirected to the build-up; retire the old shell and remove the Lumen button (ADR 0099). |
| **twins** | The twin pages inside Lumen with the channels track's Outlook, Slack and WhatsApp import; the setup's channel adapter on the real client. Kept functional: connectors are not the priority. |
| **voice** | The voice front end (ADR 0096): hold to talk in the dock, her words read out, one source of truth for talking and hearing. |
| **golden** | The 50 golden paths walked through the app, sentence to build-up to workspace to Use to Develop, and the design of the projects they make brought to the prototype's. The priority after the port. |
| **locale** | Arabic across the app: the catalog (a draft for a native speaker to review), the locale setting, right-to-left layout checked page by page, Arabic typography (Noto Kufi Arabic, never letter-spaced, Western digits). |
| **parity** | A browser walk of the ported app against the prototype at 1280 × 720, 1366 × 768, 1440 × 900 and 1920 × 1080: no clipping, no overlap, no text under 12 px, keyboard paths, reduced motion. The golden paths run through buildup-engine with the measures in [FRAMEWORK.md §10](FRAMEWORK.md#10-golden-paths). |

## Contract

Wave 0's contract track laid this down on `port/contract`.

- **Client (built routes).** Every route the daemon serves has its typed function in `api.ts`, except
  the two streams `daemon.ts` owns and the doors her browser and the engines use
  (`api.coverage.test.ts` names each with its reason). `chooseEngine` sends `override` (ADR 0055).
- **Not built yet ([ADR 0080](../../adr/0080-a-project-is-built-up-from-one-sentence-under-one-schema.md)).**
  A route a track has not built answers `501 not_built`, its reason naming the track; the stubs sit
  in `src/athena/routes_planned.py`, and a track deletes a line when it builds the route.
  `isNotBuilt(e)` in `api.ts` tells a planned control from a failure.
- **buildup-engine, buildup-stage ([ADR 0080](../../adr/0080-a-project-is-built-up-from-one-sentence-under-one-schema.md)).**
  `GET POST /buildups`, `GET DELETE /buildups/{id}`, `POST /buildups/{id}/say` (NDJSON),
  `PUT /buildups/{id}/answers/{question}`, `POST .../answers/{question}/decide` and `/assume`,
  `POST /buildups/{id}/decide-rest`, `POST /buildups/{id}/sign`, `GET /spaces/{id}/workspace`.
  Types: `BuildUp`, `BuildUpPlan`, `Profile`, `Budget`, `Question`, `QuestionOption`, `PlanPart`,
  `Blueprint`, `Picture`, `Answer`, `AccessSignature`, `WorkspaceSpec`, `BuildUpEvent`.
  `tests/test_contract_buildup.py` maps the 50 golden paths onto the plan and back.
- **develop ([ADR 0081](../../adr/0081-after-delivery-an-outcome-with-receipts-and-one-signed-path.md)).**
  `GET /spaces/{id}/outcome`, `GET POST /spaces/{id}/develop`, `GET /reuse`,
  `GET DELETE /reuse/{id}`, `POST /reuse/{id}/start`. Types: `Outcome`, `OutcomeFact`,
  `DevelopView` (grow, reuse and close previews, a signature each, the delivery review),
  `DevelopBody`, `DevelopAnswer`, `ReusePlaybook`.
- **shell, locale ([ADR 0082](../../adr/0082-tone-voice-palette-and-locale-extend-settings-compatibly.md)), built.**
  `Look.palette` (lumen, pearl, dune) through `POST /settings/look`, painted as `data-palette`;
  `POST /settings/locale` (en, ar), with `SettingsView.locale` and the `settings` event carrying
  `{locale, dir}`.
- **setup ([ADR 0082](../../adr/0082-tone-voice-palette-and-locale-extend-settings-compatibly.md)).**
  `SettingsView.tone` (writing dials read from the manner, built; talking and hearing at defaults),
  `POST /settings/tone` (stubbed). Types: `Tone`, `ToneBody`. The tone's talking and hearing map
  onto `POST /settings/voice`.
- **voice ([ADR 0069](../../adr/0069-a-voice-hears-and-reads-and-never-writes.md)), built on `main`.**
  `GET /voice`, `POST /settings/voice`, `POST DELETE /voice/install`, `POST /voice/hear` (a WAV in),
  `POST /voice/say` (audio, `requestBlob`), and `/voice/session` for the ChatGPT voice; the `voice`
  event carries `VoiceStatus`, `voice_session` a `VoiceNote`. Our ADR 0082 voice stubs were withdrawn
  in its favour. Connected apps (`/links`, [ADR 0068](../../adr/0068-a-connected-app-reaches-athena-until-revoked.md))
  came with it; every one of these routes has its `api.ts` function but `/links/mcp`, the apps' own door.
- **engines, setup ([ADR 0083](../../adr/0083-openai-engines-are-planned-and-one-cap-covers-every-project.md)).**
  Built: `EngineId` `openai_api` ([ADR 0095](../../adr/0095-openai-on-the-persons-key-and-an-engine-tried-before-it-is-chosen.md))
  and `codex` ([ADR 0067](../../adr/0067-codex-is-an-engine-with-only-athenas-tools.md)), so no
  engine is planned; `KeyProvider` `openai` (`OPENAI_API_KEY`, sealed like the others);
  `EngineOption.sign_in`, asked of the program; `GET /ledger?months=N`; `POST /engines/{id}/probe`
  and `GET /engines/{id}/models`. Stubbed: `GET POST /spend` (setup). Types: `EngineModels`,
  `CandidateProbeBody`, `GlobalSpend`, `GlobalSpendBody`, `LedgerMonth`.
- **channels, events ([ADR 0084](../../adr/0084-chat-channels-are-named-before-built-and-events-resume.md)).**
  Built: event ids on `/events` and resume from `Last-Event-ID` or `?last_event_id=` (`resync`
  when it cannot), which `subscribe()` sends; `twin_changed`, `receipt_filed`, `spend_changed`,
  `memory_changed` published. Stubbed: `ConnectorKind` and `ChannelKind` `slack`, `whatsapp`,
  `outlook` (the connector routes answer 501 for the channels track). The `voice` event is ADR 0069's.
- **codes ([arabic](../../features/arabic.md#decisions), the owner's answer 2).** `Phrase` (`{code, values}`)
  and a `<field>_code` beside each field the daemon words for the window, in that field's shape: a
  refusal's `reason` (`ErrorBody`, the streams' error events), the outcome and the develop view, the
  retention statement, a card's label, an engine's reasons, a connect's detail, a routine run's note,
  and a twin's mission note, beats and pause. All optional; `tests/test_contract_codes.py`.
- **reply threads, character (23 Dec; ADR NEXT-e, [needs](../../features/needs.md#decisions), and ADR NEXT-a,
  [lumen](../../features/lumen.md#decisions)).** A page's `Character`: a preset, six axes (warmth, voice,
  density, shape, material, tempo), a hue and who set it, on `SpaceSummary.character` and through
  `SpacePatch` (now in the contract), with the `CHARACTER_PRESETS` table the owner reviews case by case.
  `Block.variant` (`PartVariant`, the kinds in `VARIANTS`), `ItemBody.group`, and the reply's outline:
  `OutlineSlot`, the `outline` and `slot` turn events, `OutlinePart`. `tests/test_contract_port.py`.
  Kept: a space's `character` (the person's through `POST /spaces/{id}`, Athena's through
  `Spaces.set_character`, which never overwrites the person's), a part's variant checked at the report's
  door (the vocabulary stays 4: no part was added), a checklist line's `group` on its `item` and in
  `CheckItem`, and the settings `reply_threads`, `reply_talk_waits`, `reply_parts_at_once`,
  `reply_outline_model` and `reply_build_model`, declared for the threads to read.
- **composition (23 Dec; [COMPOSITION](COMPOSITION.md)).** The decision panel: `ShapeAsk.kind` (`AskKind`
  scope, detail, keep) and `resolved`, `ShapeOption` with a note, an `OptionApproach`, a `PictureRef`, a
  cost and a keep ask's `KeepLife`, the caps `ASKS_CEILING` and `OPTIONS_CEILING`, `AskSayBody`; questions
  first as the outline's `mode` (`OutlineMode`, on the `outline` event and `OutlinePart`). A checklist
  line's cost and its layer: `ItemBody` and `CheckItem` gain `cost`, `currency` and `detail`
  (`ItemDetailKind` choose, plan, letter); `ItemDetail` with its `DetailOption`s, a plan as a part, a
  `LetterDraft` (a draft only), the `DetailStreamEvent` stream and `ChooseBody`. The blueprint graphic:
  `BlockKind` `overview`, whose value is `BlockValue.overview`, an `OverviewSpec` of `OverviewTile`s and a
  dashboard's `ListingRow`s (`OverviewKind`, `OVERVIEW_TILES_MAX`); never in the composer's kit, so the
  vocabulary stays 4. The look's palette: `Character.palette` and `CharacterPresetDef.palette`, the
  celebration preset wearing Pearl. `tests/test_contract_port.py`, key "composition".
  Planned (501): `space_ask_say` (panel), `space_item_detail`, `space_item_choose`, `space_picture`
  (detail), `space_overview` (overview); a line's layer is addressed by any revision's record id, since an
  item's key holds a slash. Kept: the settings `questions_first`, `asks_max`, `options_max`, `read_sites`,
  `pages_read_max`, `pictures_site`, `pictures_generate`, `pictures_generator` (none until the owner
  says), `pictures_generated_max`, `overview_thread` and `listings_max`; a character's palette checked at
  the door; a checklist line's cost, currency and layer kept on its `item` and carried in `CheckItem`;
  the outline's mode carried on its event and part; the fourth thread run and its spec shown as a part.
  Stubs with their final signatures, one owner each: `needs/asks.py` (panel), `needs/detail.py`,
  `needs/part_prompts.py`, `pictures/`, `web/` (detail), `needs/overview.py` (overview), and the
  window's `needs/Decision.tsx`, `use/detail.tsx`, `use/overview.tsx` and locale files
  `decision`, `detail`, `overview`. `tests/test_composition_seams.py`.

## Gates for every track

```bash
uv run ruff check src tests && uv run ruff format --check src tests && uv run mypy && uv run pytest -q
pnpm -C apps/desktop typecheck && pnpm -C apps/desktop lint && pnpm -C apps/desktop test
node scripts/check.mjs
```

A track that changes what is on screen also runs its browser walk against the daemon (the app in
a browser on port 1420 with `?daemon=&token=`) and reports what it saw.

## Open decisions carried from the prototype

- Reply placement: decided 22 Dec, all three stay, Floating by default.
- Setup step counters change as answers add steps; "✓ 0 of 7" sits beside "Question 1 of 7"; the
  Signature chip shows a check before anything is signed.
- The Arabic copy needs a native speaker before anyone outside the team sees it; none is available
  during the port (22 Dec), so it ships as a labelled draft.

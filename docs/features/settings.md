# Settings - the engine, the look, the accounts and the data, in one place

Built 2026-10-31. Decision: [ADR 0012](../adr/0012-settings-live-in-the-daemon-and-the-engine-choice-needs-no-restart.md). Ported from Athena Portable's setup module (its Mind depth); what was not ported, and why, is in the ADR.

## What it does

Since 2026-12-22 the page is Lumen's: [Settings in Lumen](lumen-settings.md) shows every setting below, live,
and more (the monthly cap, manner, voice, connected apps, people, costs, export). This section keeps what each
setting means. `#settings` in the main window (**Settings** in the dock, or its tile on the surface) was an
overview in the variant's mind idiom (ADR 0016): five instruments, each a glyph with a standing word and one line.

| Tile | Standing | Level (`#settings/<item>`) |
|---|---|---|
| Engine | set / not yet / needs you / checking | Choose which engine runs her turns (Muse, Muse Code, Claude Code, Codex, the Claude API, the local model, Simulated). An engine that cannot run here is shown with the reason and cannot be picked. The Muse key section (add, replace, remove, check) sits below. |
| Look | the theme | Theme (auto, dark, light), text size (standard, large, largest), motion (system, calm). Both windows change at once. |
| Athena's manner (daemon only, no tile yet) | - | How she speaks to you: length (brief, balanced, detailed), warmth (plain, friendly, warm), challenge (rarely, sometimes, often), check-ins (off, sometimes, often). Hers alone; a twin keeps its own dials ([ADR 0040](../adr/0040-athenas-manner-is-the-persons-choice-and-hers-alone.md)). |
| Accounts | set / not yet / needs you | Gmail and Notion as connected for Twins, read-only, with a link to Twins where they are connected. |
| Data | local | The folder this computer's Athena keeps everything in, and what is in it. |
| Devices | N paired / none yet / N waiting for you / checking | Pair a phone or another computer: [Devices](devices.md) (ADR 0017). |

Below the instruments, **Show the welcome again** opens [the first meeting](first-meeting.md) again. Nothing already set
changes until it is answered anew.

A write that the daemon refuses is shown beside the control that made it, in the daemon's words,
and the stored choice is shown again.

**A newer version.** An installed copy asks GitHub's release page once a day whether a newer Athena is out, and a [notice](lumen.md#notifications) says so; it opens the release's page, and dismissed it does not come again for that version. Nothing is downloaded or installed. The switch and the hours (`update_check`, `update_check_hours`) can be changed in a chat; Local-only and a copy run from its source ask nobody. `src/athena/updates.py`, `lumen/shell/updates.ts` ([ADR 0184](../adr/0184-an-installed-copy-asks-once-a-day-whether-a-newer-one-is-out.md)).

**Tidying her memory.** The setting "Tidy her memory once a day" (`memory_tidy`, on by default) says beside it that she asks the engine at most 6 times a day for it. Off, nothing is read, and Athena's page says it is off ([Memory](memory.md#what-she-tidies-by-herself-adr-0180)).

## How it works

- **Daemon.** The rows are in the daemon's `settings` table (`src/athena/settings.py`): `theme`,
  `type_scale`, `motion`, `engine`, beside the existing `active_space_id`. Routes in
  `src/athena/routes_settings.py`: `GET /settings` (a `SettingsView`), `POST /settings/look` (any of
  the three, all or none), `POST /settings/engine` (one engine), `POST /settings/memory` (how long
  exchanges are kept, [Memory](memory.md), ADR 0039), `POST /settings/manner` (any of the four, all
  or none, ADR 0040). Each write answers the whole view.
- **Palette and locale (daemon only, [ADR 0082](../adr/0082-tone-voice-palette-and-locale-extend-settings-compatibly.md)).**
  The look has a fourth row, `palette` (lumen, pearl, dune; lumen by default), painted as
  `data-palette`. `POST /settings/locale` stores `en` or `ar`; the view and the `settings` event
  carry `{locale, dir}`, with `rtl` for Arabic. Lumen chooses it in the setup's Look menu; the Settings
  page shows the key `locale.ar.draft` beside Arabic, since the Arabic is a draft no native speaker has
  reviewed. Under `ar`, her chat, build-up and report instructions carry one `## Language` section
  asking for Modern Standard Arabic; a twin's never do ([Arabic](arabic.md), ADR 0089).
- **Effects (ADR 0120).** The look's row `effects`, `auto` by default, `full` or `light`: how much the main window draws.
  With `auto` each window goes by how fast its own computer draws ([Lumen](lumen.md), "How much the window draws").
- **Her form, and light by the clock (ADR 0109).** The look has two more rows: `form`, which of her fourteen forms she
  has (`flock` by default; one this version does not know reads as `flock` and stays in its row), and `light_by`, `hand`
  or `clock`. By the clock the windows paint Pearl from 7, Dune from 17 and Lumen from 21 (`lumen/theme/clock.ts`), and
  `palette` stays what the person chose, so going back to the hand brings it back.
- **The person's own colour (ADR 0127).** The look may carry `accent`, a hue from 0 to 359 on the OKLCH wheel; the palette
  decides how light and strong it is. The field is left out until somebody chooses, and `accent: "own"` in
  `POST /settings/look` leaves it out again. Without it the windows wear what her form brings, or the palette's own
  (ADR 0131). A stored value that is no hue reads as none.
- **What she calls the person (ADR 0110).** `GET POST /settings/person` keeps one name, at most 40 characters, for every
  project. It goes into her chat instructions, her talk with a paired computer's Athena, a question's thread and the
  meeting's questions; never into the first message to an engine, a routine, a twin, a connected app or an answer that is
  read by a program. An empty one forgets it. The export carries it.
- **The tone ([ADR 0090](../adr/0090-the-first-run-is-the-lumen-setup.md), 2 and 3; `src/athena/tone.py`).**
  `POST /settings/tone` takes any of `writing`, `talking` and `hearing`, all or none, and answers the
  whole view; an unknown part or setting, an empty body or part, or one bad value refuses the whole
  body and nothing is written. No event is published: the `settings` event carries the look and the
  locale only.
  - Writing is four dials of 0 to 4, rows `tone_warmth`, `tone_brevity`, `tone_challenge` and
    `tone_initiative`. Storing dials stores all four, those not named as they read now. In the same
    transaction it writes the manner they map to, so her instructions and `POST /settings/manner` keep
    working.
  - `GET /settings` answers the stored dials only while the manner still maps from them. Before any
    are stored, or once the manner was changed on its own, they read from the manner.
  - Talking and hearing are stored once, in the voice's own rows (`voice_speak`, `voice_name`,
    `voice_rate`, `voice_hear`; [voice](voice.md), [ADR 0096](../adr/0096-the-voice-front-end-holds-to-talk-in-the-dock-and-reads-her-words-from-one-store.md)):
    text only is speaking off, summaries and talk keep a speaking side that is on (else this
    computer's), the speed is the pace over 100, and hearing by this computer, the ChatGPT plan or
    typing only is `on_device`, `chatgpt` or `off`. The tone keeps only what the voice has no setting
    for: `tone_talk_mode` (summaries or talk), `tone_talk_detail`, `tone_talk_delivery` and
    `tone_hold_key`. A missing or unknown row reads as the default: short, friendly, `ControlRight`.
  - Only `tone.voice_of` and `tone.set_voice` read or write them. A change through the tone is held to
    the voice's rules (local-only refuses ChatGPT with the same words), ends what a changed side had
    live, and is told as `voice`.
  - A voice is one of the ids `GET /voice` lists (ADR 0090's short ids are still taken; null or ""
    clears it), the speed 0.8 to 1.2, and the hold key as `KeyboardEvent.code` names it. A voice named
    while speaking is off is kept for when it is on.
- **OpenAI ([ADR 0083](../adr/0083-openai-engines-are-planned-and-one-cap-covers-every-project.md),
  [ADR 0095](../adr/0095-openai-on-the-persons-key-and-an-engine-tried-before-it-is-chosen.md)).**
  OpenAI API (`openai_api`) is OpenAI's Chat Completions on the person's key
  (`src/athena/engine/openai_api.py`): ready with an OpenAI key, `no_key` without, refused under
  local-only, chosen only by the person, `gpt-6.2-sol` unless a model is named; `OPENAI_BASE_URL` may
  name only `api.openai.com` or this computer. Codex (`codex`) is listed with readiness `planned` and
  the reason; it cannot be chosen, and `ATHENA_ENGINE` naming it stops the turn on that reason. An
  OpenAI key is kept like the others (`provider: "openai"`, `OPENAI_API_KEY`). Engines that sign
  in through their program carry `sign_in` (`signed_in`, `signed_out`, `unknown`) and, when it is not
  `signed_in`, `sign_in_reason` with the fix: Claude Code is asked `claude auth status --json` on this
  computer (no network, no token read), Codex's `codex login status` is read the same way
  once it is built, and Muse Code reads `unknown` (`src/athena/engine/sign_in.py`, ADR 0095). `GET /settings`
  and every write that answers the same view say what is kept, and wait for a program only the first time;
  the read asks again behind an answer older than 5 s, and an `engine` event tells the windows when it is
  another. A sign-in that ends in a window Athena opened is kept and told (`usage`) as it ends; for one made in a
  terminal, an open Settings page reads again as its window comes back to the front. `GET /ledger?months=N`
  adds each calendar month's totals. `GET /export` answers the person's data as
  one bundle with no secret in it ([Leave with your data](export.md)).
- **Athena's manner (ADR 0040).** `src/athena/manner.py` turns the four preferences into a "How to
  speak to this person" section that `turn._frame` puts beside `turn.LAW` in every turn; one line
  always holds: she never starts an emotional check-in. Defaults: brief, plain, sometimes, off.
  Nothing in `twins/` reads it, and it reads no twin's dials. Verified by `tests/test_manner.py`.
- **By an app.** One signed for it chooses the engine too, through the same checks ([ADR 0242](../adr/0242-an-app-sets-athena-up-on-one-signature.md)).
- **Engine.** `engine.decide(keys, stored)` (`src/athena/engine/__init__.py`, ADR 0012, ADR 0032):
  the stored choice is the engine, whether or not it can run; with none, `ATHENA_ENGINE`; with
  neither, Muse when a key is stored, else Simulated. An installed CLI wrapper is offered as ready
  but never picked for the person. A chosen engine that cannot run stops every surface's turn with
  the reason (which engine, why, and that Settings is where to choose another); no other provider
  takes it. `GET /settings` and `GET /engine` still answer, with the reason as `blocked`, and the
  Engine tile shows it. A stored engine id this version does not know (a downgrade, a hand edit) is
  kept and stops the turn the same way, in Settings and for a project; it is never read as nothing
  chosen ([ADR 0059](../adr/0059-engines-fail-closed.md)). The Meta key section lives on the Engine level only. `engine.options(keys)` says, without calling anything, whether each engine
  can run: a key on file, a program on PATH. The engine is built per request, so a choice reaches
  the next turn with no restart; choosing announces the `engine` event so both windows' lamps follow. The bar's lamp names the engine (Claude Code, Codex, Muse Code, Muse) with the model in its title, or says Simulated.
- **Manifests** (ADR 0034, `src/athena/engine/manifest.py`). Each engine declares one frozen,
  versioned manifest: the provider, where the words go (`device` or `cloud`), who pays (`own_key`,
  `plan`, `none`), how it signs in, what Athena's adapter can do (tools, streaming, usage,
  cancellation, structured output) and the only hosts Athena may call for it. Each engine option in
  `GET /settings` carries it. An HTTP engine is built only for an address on its list (https), or on
  this computer: `META_BASE_URL` pointing anywhere else stops the turn with the host named, before the
  key or a word leaves.
- **The local model and local-only** (ADR 0034 as amended). `local` runs a model on this computer
  through an OpenAI-compatible endpoint: Ollama's `http://127.0.0.1:11434/v1` unless
  `ATHENA_LOCAL_URL` says otherwise (any address off this computer is refused), the model from
  `ATHENA_LOCAL_MODEL` (default `llama3.2`). No key, no bill: its ledger rows are unpriced. Its errors
  say "the local model" (a model not pulled, a server not running). It is called directly: proxy
  variables in the environment are not read for an address on this computer, no engine follows a
  redirect, and the local engine checks its destination on every call and every request
  ([ADR 0059](../adr/0059-engines-fail-closed.md)). **Local-only**
  (`POST /settings/local-only`, `local_only` in the view) refuses every engine whose manifest sends
  the words off this computer, on every surface, with the reason; Settings shows those engines as
  `refused`. It never switches the choice: a chosen Muse stops until local-only is off or the local
  model is chosen. Every daemon surface builds its engine through `engine.for_daemon`, which reads
  the choice and local-only from the rows.
- **Codex** (`codex`, `src/athena/engine/codex.py`, [ADR 0067](../adr/0067-codex-is-an-engine-with-only-athenas-tools.md)). Her turns
  on the person's ChatGPT plan, through the installed `codex` program, default model `gpt-6.2-sol`
  (`ATHENA_MODEL`, or the project's model, overrides). A chat turn uses Athena's tools through her MCP server; drafts
  and the other surfaces use op lines. Codex's own tools are switched off by name, and a run that
  still tries one (a file, a command, a search, another agent, another server) is ended with its
  process tree and the turn stops with the reason. A Codex update that no longer knows one of those
  switches stops the turn before anything is sent. It runs only on a ChatGPT sign-in: signed out says
  to run `codex login`, and a sign-in with an API key is refused, because it bills per use. Tokens go
  on the ledger, cached input counted; no cost is reported. Verified by `tests/test_engine_codex.py`
  (captured streams) and live by `scripts/codex_seam.py` (5/5 on 2026-12-21, codex-cli 0.177.4).
- **The strongest model of each maker** (`src/athena/engine/strongest.py`, ADR 0135) stands in one file, in
  order, with the day it was looked up. A turn never runs on it unless the person chose it. A call may name how
  hard the program is asked to think (`claude --effort`, Codex's `model_reasoning_effort`), and its ledger row then
  says so (`effort`); a turn names none, as before.
- **Claude Code answers on the model asked for, or not at all**: its own move to another model when that one is not
  there is switched off (`CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK=1`), and the call says which model answered.
  **Fable** is offered for it only where the sign-in in use names a plan that includes it (Max, Ultra):
  elsewhere `claude -p` bills it as extra usage without asking, while a plan's call shows as costing nothing.
- **Athena's trial** (`athena_trial`): Claude on our key for an invited person, offered only while this version knows our service.
  Its readiness is `no_pass` until an invitation was taken here ([A free trial](trial.md)).
- **The Claude API** (`claude_api`, `src/athena/engine/claude_api.py`). Claude over Anthropic's
  Messages API on the person's own Anthropic key, streamed over httpx (no SDK), default model
  `claude-sonnet-5-5` (`ATHENA_MODEL` overrides). The turn's Chat Completions messages and tools are
  translated both ways: the system message becomes `system`, tool calls `tool_use` blocks, tool
  results `tool_result` blocks, a function's parameters its `input_schema`. Within one turn's tool
  loop the engine sends each reply back as the API wrote it, thinking blocks and signatures included.
  A refusal stops the turn in plain words; Athena asks for no server-side fallback to another model.
  Fail-closed details (ADR 0059):
  - usage the API did not report stays unknown, so the spend estimate stands;
  - a 429, 529 or 5xx before any words is tried again at most twice, on the same model, after the
    wait the API asks for (at most 20 s);
  - a reply cut at its length limit ends with a line that says so;
  - one HTTP client serves the engine.

  The probe reads the model's card (`GET /v1/models/{model}`) and spends no token. Its manifest's one
  host is `api.anthropic.com`, so `ANTHROPIC_BASE_URL` pointing elsewhere is refused. Calls are priced
  in `engine/prices.py` as estimates (est.); the input tokens its prompt cache served or wrote are
  priced at their own rates (ADR 0062). An Anthropic key never makes it the engine on its own:
  it runs only when chosen in Settings or pinned by `ATHENA_ENGINE`.
- **How an answer ended** (`engine/ending.py`, ADR NEXT-p). The three HTTP engines (Muse and the local
  model, OpenAI's API, the Claude API) never read a broken answer as finished; the words that came are
  kept with the turn.
  - A reply cut at its length limit ends with a line that says so, and none of its tool calls runs.
  - A filter, a refusal, an `error` chunk, a stream with neither a finish reason nor `[DONE]`, and a
    connection lost after the answer began each stop the turn and are said. A local server that sends
    `[DONE]` and no finish reason has finished; one that also sent half a tool call's arguments has
    that call left unrun, and it says so.
  - A body that is not the JSON it claims is said in words.
  - A conversation too long for the model (OpenAI's `context_length_exceeded`, Anthropic's 400 "prompt is
    too long" and 413) says to start a new project or choose a model with more room. Muse's and a local
    server's 400 is not guessed at: the provider's own message is shown beside it as theirs, at most 200
    characters, without the key.
  - A 404 names the model and says to change it in Settings or on the project's page.
  - When the sixth model call of a turn still asked for tools, one closing call reads their results: the
    tools stay declared, the last result says no steps are left, and a tool she asks for then is not run.
    If it says nothing, she says she ran out of steps and what she had begun. The call is held and booked
    like any other. A design turn keeps its own ending. ADR NEXT-p.
- **A card filed does not end the turn** (ADR NEXT-w; `turn.py` `_rounds`). Decision: in a chat turn she
  reads the results of a round, filed cards and reads alike, and goes on until she asks for no more tools,
  within the same six calls, the closing call and the spending limits.
  - A filing's result says the card waits, is not done, is not to be filed again, and that no step which
    only works once it is signed is taken. The same action with the same arguments in one turn answers with
    the card already filed. Nothing filed runs without its signature, a page action included.
  - Once a step that changes a page waits (a click, a field, a form), a later round files no further one:
    signed in another order, a form would go before it was filled in. She says what comes next instead.
  - A design turn and an engine that runs its own tools end as they did.
  - When she says nothing, she still says what she filed ("I filed 3 cards for you to sign.").
- **Stop and the time limit** (`engine/cli.py` `CallLimits`, `engine/wire.py`, ADR NEXT-p). Stop reaches
  every engine: a CLI's process tree is killed (on Windows the program is put in its job before its first
  step, `cli.start`, so a child it starts at any moment ends with it), and an HTTP engine's read is made in
  0.1 s slices with the limits looked at between them, so it ends within a second while waiting for the
  first byte, between words or in a retry's wait, and its connection is closed. Connecting and the TLS
  handshake are bounded by the 10 s connect timeout only.
  - A turn the person stopped is kept: their question, the words that had come (or none), the line "You
    stopped it here." as the window said it, with its code (`Turn.stopped_code`), and what its calls cost; `turn_done` is published as for any
    ended turn. A design turn stores nothing. Like any stopped turn, the reply is not
    remembered as an exchange; her next turn reads it as below.
  - The Stop holds in the calls a need's reply in threads makes under its own limits too, so a silent
    model there ends as well. A turn a connected app asked for is ended by disconnecting the app, with
    that reason.
  - `answer_max_s` (600 s by default, 60 to 3600) is one model call's time from its first byte to its
    last, across its retries; a turn puts it on each of its calls, the agent engines' runs included, and
    the end names the setting. A call outside a turn keeps the 300 s default, a draft's writing its own
    limits, and the calls of a reply in three threads the 300 s default.
- **A reply that did not finish is accounted for** (ADR NEXT-v; `conversation.py`, `turn._framed`).
  Decision: it stays part of the conversation, for her as for the person.
  - Her next turn reads the words she had said, marked as cut off: stopped by the person, or broken off.
    With no words, it reads that the question was left unanswered and that she does not answer it unless
    asked again. The engine's reason is not told to her, since its words may be the provider's. Other
    readers of the conversation (a design's, a need's parts) still get no stopped reply.
  - A question the app closed on, or died on, gets one stopped reply at the next start, "Athena closed
    before she answered." (`engines.closed`), under the id its stream named. While a turn runs, a row of
    the `settings` table (`awaiting_reply:<question>`) says its reply is owed; the turn removes it however
    it ends. Only a process that goes away leaves one, and only the daemon's start reads them (never a
    read-only open).
  - A question from before this was kept has no row and is left as it is: it cannot be told from a
    design's, which keeps no reply. So are a design's and a connected app's. A turn
    that failed unexpectedly is not called closed: nothing is added for it.
  - A reply that ended in an error keeps what its calls cost, as a stopped one does.
  - A window's own change comes back to it as a `usage` event too; it reads nothing again for that one
    (`settings/echo.ts`), since the answer to the change said it all.
  - A window that missed events (`resync`) reads again what it holds, and a reply it was waiting for.
- **The model chosen is the model that runs** (ADR NEXT-u). `POST /settings/engine` takes `model` beside
  the engine; both are stored together, so a model never follows to another engine, and choosing without
  one goes back to the engine's default. It stands over `ATHENA_MODEL`, as a project's own does. Every
  surface that follows Settings runs on it, a coding agent's run too; a project that replays before
  switching holds a new model as it holds a new engine. `GET /settings` says `model`, what the next turn
  runs on, and `choice_model`, what was chosen. In the window the model picked under Try is the one Choose
  takes, and a chosen model its provider lists no more stays shown, named so, until another is picked. A
  project's page has the same choice (`lumen/places/project/Engine.tsx`).
- **A project's own engine** (ADR 0032 as amended). `POST /spaces/{id}/engine` (`{engine, model?}`)
  gives a project its own engine and model, refused in the same words as a Settings choice that
  cannot run; `DELETE` puts it back on Settings; `SpaceSummary` shows `engine` and `model` when set.
  The project's turns, report, routines, twin and drafts build it through
  `engine.for_daemon(..., space_id=...)`, over the Settings choice, `ATHENA_ENGINE` and (for the
  model) `ATHENA_MODEL`. One that cannot run stops that project's turns with the reason, worded for the
  project; no other engine takes them. Local-only holds for it too.
- **The models an engine offers** ([ADR 0095](../adr/0095-openai-on-the-persons-key-and-an-engine-tried-before-it-is-chosen.md),
  `src/athena/engine/models.py`). `GET /engines/{id}/models` answers `{engine, models, source,
  reason?}`, the default first. `source: "provider"` is asked now: Anthropic's and OpenAI's
  `GET /v1/models` on the stored key (OpenAI's kept to chat models by name), Ollama's `/api/tags` on
  this computer, and Codex's `codex debug models` once it is built. `source: "declared"` is Athena's own
  list (Claude Code's `sonnet`, `opus`, `haiku`; Meta's names; the priced models when a provider could
  not be asked), with `reason` saying why: no key, local-only, an address off the manifest, a refusal,
  a server not running. A note carries the list price where Athena has one (est.).
- **Trying an engine before it is chosen** ([ADR 0095](../adr/0095-openai-on-the-persons-key-and-an-engine-tried-before-it-is-chosen.md),
  `src/athena/engine/candidate.py`). `POST /engines/{id}/probe` (`{model?, key?, preview?}`) makes the
  setup's writing test call and answers a `CandidateProbe`: `ok`, the reply's start, and `sent`, the
  record of exactly what leaves (to whom, what signs it in, the exact text and what goes with it, its
  size in characters and est. tokens, its cost est., what is not sent, and whether anything left).
  `preview: true` checks every rule and sends nothing. A turn's rules hold (planned, local-only, the
  manifest's hosts, a key, the program on PATH and not signed out, asked again now), and so do the
  spend limits. `key` (an engine on the person's key only, checked as a kept key is) is used for this
  call only: never stored, logged or answered. Nothing is chosen. `text` (up to 600 characters, refused above that) is the
  first meeting's: the person's own words go in place of the test sentence, with one instruction that is the same for
  everybody (ADR 0113). Every sentence of the record comes with a code, so the paper can be read in Arabic.
- **The keys' custody** (ADR 0033 as amended, `src/athena/keys.py`). A key can also be given, tried and removed in the question box ([Keys](keys.md)). One key per provider, Meta's
  for Muse and Anthropic's for the Claude API, each sealed under its own name (`model-key.meta`,
  `model-key.anthropic`); its environment variable (`META_API_KEY`, `ANTHROPIC_API_KEY`) wins.
  `POST /engine/key` takes `provider` (Meta's when omitted) and `DELETE /engine/key?provider=` removes
  one; `GET /settings` says where each rests as `keys`. A saved key is sealed by the operating
  system, as the account tokens are: DPAPI on Windows, the keystore elsewhere with the `connectors`
  extra, else the owner-only file seal (said as `file`), memory with no data dir. `META_API_KEY`
  wins. A `meta-key.json` from before is moved into the seal and deleted the first time the daemon
  opens; if the seal cannot take it the file stays and the key keeps working. `GET /engine` says
  where it rests: `env`, `sealed`, `file`, `memory`, `locked` or `absent`. With no seal, a save is
  refused rather than written in plain text. A seal that cannot be read now (a locked keystore) says
  `locked`, never `absent`: the engine that needs the key stops with the reason, and with nothing
  chosen the turn stops rather than answer simulated. The move from the plain file is monotonic (a
  sealed key always wins), and a delete that leaves the key behind says so
  ([ADR 0059](../adr/0059-engines-fail-closed.md)).
- **Look.** `ui/look.ts` paints `data-theme` (through the theme's `applyTheme`), `data-type-scale`
  and `data-motion` on the document; `ui/look.css` holds the two larger text sizes, which raise every step, headings too ([ADR 0196](../adr/0196-three-text-sizes.md)), and the calm rule.
  Each window reads `/settings` at boot; a write
  publishes `{type: "settings", look}` and both windows repaint.
- **Page.** `apps/desktop/src/lumen/settings/` ([lumen-settings.md](lumen-settings.md)); its Voice reads the
  window's one voice store, `lumen/voice/status.ts`. The old shell's
  `main/settings/model.ts` is retired with it (2026-12-22); each setting's standing is the Lumen page's.

## Verified

- `tests/test_settings_tone.py` (ADR 0090), the tone:
  - the defaults before anything is stored;
  - the dials stored, the manner they write and her instructions reading it;
  - a later manner winning, partial bodies, and stored dials that do not read;
  - talking and hearing stored, read back, cleared and read as defaults;
  - every refusal leaving nothing written;
  - the seam called directly, no other module naming its rows, and a reopen.
- `tests/test_settings.py` (18 cases, through the real app): defaults, a look written and heard as
  an event, partial writes, every bad look refused whole, unknown stored rows read as defaults,
  engine readiness per engine, a choice moving `/engine` and the next build, refusals (no key, not
  installed, unknown), a choice beating `ATHENA_ENGINE`, a choice that cannot run staying the choice (ADR 0032), a key saved making Muse choosable, the data folder and a
  look surviving a reopen. `tests/test_engine_choice.py` also checks no silent switch: a blocked
  choice stops the turn, the probe and the report's compose with one reason while Settings and
  `/engine` still answer, a pin, the defaults with and without a key, and a CLI on PATH left unused. `tests/test_contract_parity.py` covers every enum and
  shape. `tests/test_engine_choice.py` checks every route hands over the stored choice.
- `tests/test_engine_manifest.py`: one frozen manifest per engine id, the declarations, Settings
  showing them in the contract's order, the Muse allow-list (its host over https, loopback, look-alike
  hosts, plain http, non-URLs), loopback read never resolved, a refused base URL never sending, and a
  turn stopping on it in plain words.
- `tests/test_engine_local.py`: the local engine streaming text, tool calls and usage with no key on
  loopback, its errors in its own words, the model and address from the environment, an off-device
  address refused, a turn on it through the daemon (unpriced row), local-only refusing every cloud
  engine in Settings, stopping a chosen Muse on the turn, the probe and the report's compose with one
  reason and nothing sent, a pin and the default held too, the event and bad bodies, and the row
  surviving a reopen.
- `tests/test_engine_local_transport.py` (ADR 0059, two real loopback servers, nothing leaves the
  computer): with a proxy named for every scheme and no bypass, the local engine and a Muse stand-in
  on loopback reach the model and the proxy sees nothing; a redirect stops the call and the probe
  with where it pointed; an off-device local address is refused on the call and the probe with
  nothing sent.
- `tests/test_engine_claude_api.py` (30 cases, mock transport only, the real API is never called):
  the request (endpoint, `x-api-key` and version headers, system, messages, tools, no forced tool
  choice or sampling fields), a history opening on Athena's line, text and usage (cached input
  counted), a tool call from its JSON fragments, thinking blocks sent back unchanged with the tool
  results, a reply rebuilt from its calls, a refusal, a reply cut short running no tool call, a stream
  error and a cut stream, HTTP errors never echoing the key, an unreachable API, an unstreamed answer,
  the token-free probe, the masked key, the est. prices, one sealed key per provider with its own
  environment variable, the key route's `provider` and Settings' `keys`, an Anthropic key alone never
  choosing Claude, a choice without a key stopping, the default model and `ATHENA_MODEL`, an address
  off the manifest and local-only refused, and a turn through the daemon priced as an estimate.
- `tests/test_engine_claude_api_hardening.py` (25 cases, mock transport only, ADR 0059):
  - absent usage: a stream or an answer without usage yields none, and a start-only count is not
    taken for the reply's; a turn through the daemon leaves its ledger row unpriced and its estimate
    spent;
  - retries: 429, 500, 502, 503 and 529 are tried again on the same model, at most twice, after the
    wait asked for (`retry-after-ms` before `retry-after`). There is none when the wait is too long,
    when the API says not to, for a 400, 401, 402, 404 or 413, or for an error mid-stream;
  - a cut at `max_tokens` says so and runs no tool call;
  - one client across three calls and a probe;
  - the kept replies bounded, with a live tool loop longer than the bound keeping every reply it
    sends back.
- `tests/test_engine_unknown_choice.py` (ADR 0059): an unknown stored engine raises in `decide` and
  the build, with a pin and a Meta key present, and is shown as `blocked`; in Settings it stops the
  turn and the probe with nothing sent, Settings and `/engine` still answer, and the row is kept; for
  a project it stops that project while the core runs on Settings.
- `tests/test_engine_per_project.py` (16 cases): a project from before the columns following
  Settings, the route setting and clearing a project's engine and model, its refusals in plain words
  (bad engine, bad model, the simulated engine with a model, an engine that cannot run, an unknown
  project), two projects' turns running on their own engines and models (local and the Claude API)
  while the core stays on Settings, a project's engine beating the Settings choice and the pin, one
  that cannot run stopping only that project with its own wording, local-only refusing it, the
  report, twin, draft and turn surfaces building for their project, and a routine's host doing so.
- `tests/test_keys.py`: the platform seal round-trips and survives a reopen (DPAPI ciphertext holds
  no plaintext on Windows), a plain file moved in once, a failed move keeping the file and saying so,
  no seal refusing a save, delete destroying the sealed value and any plain file, the file seal
  labelled `file`, `repr` masking, and the daemon's route sealing.
- `tests/test_keys_locked.py` (ADR 0059): a locked seal reads `locked` for both providers; with
  nothing chosen it stops the turn with the seal's reason (through the daemon: 503 and nothing
  sent); a chosen Muse or Claude API names the seal, not a missing key; the environment's key still
  wins; a newer sealed key survives an old file that could not be deleted; the file goes once the
  seal holds its key, stays beside a different one and behind a locked seal; a delete that leaves
  the file or cannot confirm the seal says so.
- Desktop: `lumen/settings/settings.test.tsx` (see [lumen-settings.md](lumen-settings.md); each setting's
  standing), `lumen/settings/engine.test.ts` (the engine's standing from the view alone: unknown,
  simulated, set by `ATHENA_ENGINE` or blocked there, a chosen engine that cannot run with no stand-in,
  a signed-out plan), `ui/look.test.ts` (the attributes, large sizes checked
  against `tokens.css`, the calm rule), the main window painting the stored look at boot and a look
  changed elsewhere (`main/App.test.tsx`), and the
  three API paths (`lib/api.test.ts`).
- Not yet seen in a running Tauri window; the gates above are the evidence.

## Limits

- The desktop has no control for a project's own engine yet (the route and the `SpaceSummary` fields
  are there), and `GET /engine` and the bar's lamp show the Settings choice, not the open project's.

- The desktop has no field for the Anthropic key yet: the route and `api.saveKey(key, "anthropic")`
  are there. The Claude API engine sends no prompt-cache marks and sets no effort (the model's
  default); either could lower cost or latency.

- The local model's address and model come from the environment (`ATHENA_LOCAL_URL`,
  `ATHENA_LOCAL_MODEL`); there is no Settings control for them yet, and the desktop has no switch
  for local-only (the route and the view field are there).

- A window paints the default look until `/settings` answers on boot (a loopback round trip).
- "Ready" for a CLI engine means the program is on PATH, not that it is signed in; the first turn
  or the probe says that.
- The larger text sizes override the `--fs-*` steps outside `tokens.css`; a new size that they do not
  reach fails `ui/type.test.ts`. Her own pages are made larger as a whole (`lumen/pages/frame/door.ts`).
- Not ported: voice and the microphone, tabs, the brain folder, skins and avatars (no counterpart
  here; reasons in the ADR).

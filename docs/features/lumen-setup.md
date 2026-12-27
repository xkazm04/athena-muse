# The setup - the first run's settings by hand, in Lumen

Built 2026-12-22 (the port's wave 1, the setup track). Design: the Lumen prototype's setup in
`docs/concepts/next-gen-ui/` (`DESIGN.md` "First run: setting up Athena"). Decision: ADR 0090.

## What it does

Until 2026-12-27 this was the first run. That is [the first meeting](first-meeting.md) now (ADR 0113), and "Set up by
hand" leads from it to here until an engine works. Whoever came here stays here; at the next start the meeting opens again
if there is still no engine she can run. The address of each step is the same (`#setup/<step>`), and nothing already set
changes by opening it.

- **One question at a time, Athena's blueprint behind it.** The question stands mid-stage and the parts
  it fills stand beside it, wired to Athena. A hovered option previews into its part; an answer lands
  there, and "Show" puts the blueprint forward to see it. B gives the blueprint the whole stage, and the
  pill (or B again) brings the question back. Digits pick the option that shows them, Enter and Space press what has the focus (Enter the main button
  when nothing pressable has it), and a
  part opens its details on a click.
- **Every question can be decided for you.** "Decide for me" takes the suggestion, "Not sure yet" takes
  it and lists it under Revisit later on the summary, Back returns one question, and each phase can be
  skipped. Details explain each question.
- **Engine (required).** Which account she thinks with, a provider (Anthropic, OpenAI) by how you pay
  (a plan you sign in to, or a key), or a model on this computer. A cell the daemon cannot offer shows its
  reason. A plan signs in through its program (a signed-out one names its command, to copy); a key is kept in the keystore and never shown again; a key asks for one monthly
  cap over every project. The test call shows the daemon's own preview first (what is sent, to whom, its cost,
  est.) for the model that will run, and after it what was sent and the reply; only the person sends it. The
  trusted frame signs the choice before anything is stored.
- **Tone (optional).** Three rounds of "which reply sounds right?" set four writing dials, a sample
  reply shows them, and the dials can be adjusted by hand. Whether she talks, in which voice and at what
  pace, and what hears you (this computer, your ChatGPT plan, or typing only) follow; your computer's own
  speech service is shown as planned with its reason.
- **Twin (optional).** A voice of your own for email (Gmail, or Outlook on your own Microsoft app) and
  chat (Slack on your own app's token, or WhatsApp from a chat you exported and dropped in): the
  account, the messages it learns from, the traits it read (each kept or dropped), the topics that ask
  you first, and a signature. On WhatsApp every draft is yours to send by hand, and the setup says so.
  The mirror behind the question shows each channel's account, message and draft. The accounts offered
  are the ones `GET /connectors` lists (one it does not list says so); Outlook's or Slack's examples are
  read by adding that line to the twin (`POST /twins/{id}/channels`), and a WhatsApp chat goes to
  `POST /twins/{id}/import` (the contract's `ImportBody` and `ChatImport`), all through `channels.ts`
  (ADR 0097). The topics that ask first are rules on Gmail, Outlook or Slack.
- **The summary** names what is set, what is left at its default, and what to revisit; Start opens the
  first project.
- **Her voice lines** (voicelines). Every line she says in the setup has a voice line beside its text,
  shorter and more direct, written to be heard. Once speaking is on, the setup speaks the voice line and
  shows the text whole ([voice](voice.md)). Her words stand in the panel's slot without her name row, so
  without the reading controls and the "Said in short" mark the bubble has elsewhere, as before. How much she says and how follow the talking tone: the gist is the voice line's first
  sentence, "full" says a longer voice line where the text holds more, and plain or warm change the words
  of her greetings and the ends of a phase. The voice samples in the tone step play as they did.
- **Looks.** Lumen, Pearl and Dune. Pearl and Dune draw the blueprint's grid as an eight-point star
  lattice, set the greeting under an arch, and put Arabic beside the English (Dune adds dunes and a
  serif). The stage mirrors whole under an Arabic locale, where the Arabic companions step aside
  because every word already reads Arabic; the Look menu also holds the language, Arabic marked a
  draft (ADR 0089).

## Decisions

- **The setup at 768 px tall and less** (the differences track, 22 December 2026; the owner approved the
  parity walk's difference). The prototype scales its stage to the window; the port keeps its type sizes
  (the 12 px floor), so at 1280 × 720 and 1366 × 768 the engine's matrix and the Ready summary scrolled
  inside the card (the card's content 525 and 573 px tall in a 438 px card at 1280 × 720). At 768 px tall
  and less "Why I ask" stands on one line (whole in its tooltip when cut), an option's second line in the
  matrix and a Ready row's second line step aside from sight (still read to a reader that hears them, and
  in the option's or row's tooltip), Revisit later reads on one line, and the card gives up spacing; no
  type size changes. Both now fit whole: 429 and 424 px of content in 438 px at 1280 × 720. The 1920 ×
  1080 setup keeps its type sizes and spacing, as the owner decided.

## How it works

- `apps/desktop/src/lumen/setup/`: the stage (`SetupStage.tsx`), the question card and summary
  (`card.tsx`), the blueprint (`world.tsx`), the shared question kinds (`kinds.tsx`), one file per phase
  (`engine.tsx`, `tone.tsx`, `twin.tsx`), the walk kept on this computer (`walk.ts`), the runner
  (`run.ts`), the daemon reads (`daemon.ts`), the voice and channel adapters (`voice.ts`, `channels.ts`),
  the Arabic (`arabic.ts`)
  and the sheet (`setup.css`). Words are `setup.*` in `lumen/locale/en.setup.ts`.
- The daemon keeps every setting: the engine, the key, the cap (`GET POST /spend`), the tone
  (`POST /settings/tone`) and the twin. Only the walk itself (who decided, what was marked Not sure yet)
  stays in the window.
- Voice (ADR 0069) is reached through `lib/api.ts`, its state kept in one store with the dock
  (`lumen/voice/status.ts`, ADR 0096): `GET /voice`, `POST DELETE /voice/install` (the size stated before
  anything is fetched) and `POST /voice/say` for a sample. The tone step's talking and hearing go to
  `POST /settings/tone` only; the daemon stores them in the voice's own rows. A side that cannot run yet
  keeps the choice and shows the reason.
- `apps/desktop/src/main/firstRun.ts` decides when the first run opens; `FirstRun.tsx` is retired.
- Her lines go through `speak()` in `run.ts` only, each a `Line` from `line(key)` (`lumen/voice/lines.ts`):
  the text is `key`, the voice line `key.say`, with `key.say.full`, `key.say.plain` and `key.say.warm` where
  a setting changes the words. A phase's `hi` and a step's `said` are typed `Line`, and `line()` takes only a
  key whose `.say` is in the catalog, so a line without a voice line does not compile.

## Decisions

**The setup shows what is in force (ADR NEXT-ah).** The walk in the window is how far the person got; what Athena
runs on is the daemon's answer. The summary's engine, limit, tone and voice are drawn from `GET /settings` and `GET
/spend`, read afresh each time the setup opens, and say "Reading…" until they are. Settled on opening: the walk's
answers are overwritten by what is in force, so a setup opened again starts from it, an engine chosen in Settings
counts as the engine phase done, and confirming without a change writes nothing (not even a pace between two of
the setup's five). A monthly limit changed with the engine already in force is stored when it is picked, a refusal
keeping the question open; at a first signature the limit is stored before the engine is chosen, so a refused one
chooses nothing. Skipping the tone stores and forgets nothing, and says what stays. A twin whose project was erased
is forgotten by the walk. A test result, and a held switch, belong to the engine, account, key and model they
were for and go when one changes; a test that failed or was not run is said on the signature and stays on the
summary until one passes. A key replaced in Settings, not here, looks the same to the setup: not told apart.
The setup does not trap: the suggestion is an account ready here (a plan, then a kept key, then the model on this
computer when its server lists one), and with none ready there is none and no Decide for me; every engine step can
be left for later in one press, which skips the setup or keeps the engine in force; "Check again" asks the program
itself through a preview, past the answer the daemon keeps 15 s; the focus moves to each new question. A plan
account switched among several in Settings looks the same to a kept test result: not told apart.
A twin learned and signed here drafts nothing yet, and the setup says so: its row names what is left (its page's
questions, one rehearsal, or issuing it, read from the twin itself) and opens that page; "Everything is set" is
said only of a live one. An answer belongs to its run: one that lands after the phase was opened again moves nothing.

**Her voice lines are her own, shorter than her text** ([voice](voice.md#decisions) holds the whole
decision). In the setup:

- **Detail by one line, delivery by variants where it matters.** Each line has one voice line written for
  "short", with its point first, so "gist" is its first sentence and needs no line of its own. "Full" has a
  longer variant only where the text says more than the short line (seven lines, such as why she has no
  model of her own); elsewhere the short line is the whole of it. Plain and warm change the words only of
  her greetings and the ends of a phase (eight lines, two variants each), where warmth is heard; an answer
  confirmed reads the same in every delivery. A line has a full variant or delivery variants, never both,
  so no setting is lost to another. Variants for all nine pairs on every line would be about 400 lines in
  each language for differences no one hears.
- **Never longer than the text, and nothing a voice reads badly**: no bracket, colon, symbol, list or
  figure (an amount is a slot said in words: "25 dollars a month"), and a slot only where the text has it.
  A number with its measurement stays on screen ("about two minutes (est.)" is not said).
- **The twin's voice step had no line of its own.** It said "You told it", the label of a trait the person
  gave; it now says "That's chat. Now email, which usually reads differently." when email follows, else
  "That's its voice. Now the limits: what it should never do alone.", as the prototype has it.
- **A stage's first line is read** once it settles, also when the stage opens before the shell follows her
  replies, so the setup's greeting is heard on a window that opens straight into the setup. Its voice line
  is worded when it is said, not when it is shown: the setup greets before her settings arrive, and a
  greeting worded then said the friendly line whatever the tone (seen in the walk).

## Verified

- `lumen/voice/lines.test.ts`: every voice line no longer than its text, with no bracket, symbol, list or
  figure, filling only its text's slots, with its Arabic; a full variant or delivery variants, never both;
  gist, short, full, plain and warm pick the line they should, in the locale.
- `lumen/setup/lines.test.ts`: the setup speaks only through `speak()`, and every key it says has its voice
  line in English and Arabic.
- Driven in Chromium at 1366 × 768 and 1280 × 720 with speaking on (voicelines), the audio player stubbed and
  each line asked of `POST /voice/say` recorded against the words shown: the engine's greeting, deciding
  for the person, a dock prompt, the tone's and the twin's greetings each said as their voice line, shorter
  than the text and with no bracket, symbol or list; the twin's greeting at gist and plain ("A twin drafts
  as you.") and at full and warm, read from the tone the daemon keeps although the setup greets before it
  arrives (the walk found it said the friendly line; fixed). Nothing under 12 px, nothing cut or outside
  the window, 0 console errors from the app, 0 requests beyond loopback.
- `lumen/setup/setup.test.tsx`, her voice lines: the voice line spoken and the text shown whole with
  "Said in short"; full and warm, gist and plain; every line said in a walk with a voice line no longer
  than its text.
- `lumen/setup/setup.test.tsx`, what is in force: the summary against a walk that says otherwise, the reading
  state, an engine chosen in Settings, a second opening that writes nothing, a refused limit in a review and at the
  signature, the tone skipped after a choice, an erased twin. Not tried in a browser.
- `lumen/setup/setup.test.tsx` and `short.test.ts`, the way through: the sign-in command copied and checked
  again, the suggestion with a plan, a key, only the local model or nothing ready, local-only, leaving for later,
  Enter and the digits, the focus, the greeting's two faults (read from the sheet). Not tried in a browser, with a
  screen reader or a model server.
- `lumen/setup/setup.test.tsx`: the greeting, the engine matrix with a planned cell and its reason,
  Decide for me, B and the pill, hearing through the tone, stored once in the voice, with the system
  service planned, voice's
  download with its size, the summary's Revisit later; the accounts `GET /connectors` lists (one it does
  not list says so), Slack's token, Slack's examples read by adding Slack to the twin, WhatsApp's import
  (who is in the chat, then the person's own messages), an export the daemon refuses.
- `main/firstRun.test.ts`, `main/App.test.tsx`: the first run opens the meeting and an address of the setup stays the
  setup, Skip keeps it shut, a signed engine step keeps it shut.
- The stylesheet gates (`lumen/gates/`): logical properties, palette tokens, type of 12 px and over.
- `lumen/setup/short.test.ts`: the 768 px block changes no type size, sets why she asks on one line,
  hides an option's second line from sight only, and keeps the sticky foot flush with the card's padding.
- The differences walk (22 December 2026, Chromium on the showcase daemon, Lumen): the engine's first
  question and the Ready summary at 1280 × 720 and 1366 × 768 scroll nothing (before: the card's content
  525 and 573 px in 438 px at 1280 × 720, 525 and 573 px in 486 px at 1366 × 768; after: 429 and 424 px,
  the card fitted to them), no text under 12 px, no console error, no request beyond loopback; at
  1920 × 1080 the card is as it was.
- The polish walk (22 December 2026, Chromium on the showcase daemon, the voice on this computer stood in
  with six voices): at 1280 × 720 the fifth and sixth voice samples stood 39 px under the card's sticky foot,
  and reaching the fifth from the keyboard left it there; the card now scrolls what the keyboard reaches
  clear of the foot (0 px under it at 1280 × 720 and 1366 × 768), and tabbing on into the foot keeps it in place.

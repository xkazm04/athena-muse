# The setup - Athena's first run in Lumen

Built 2026-12-22 (the port's wave 1, the setup track). Design: the Lumen prototype's setup in
`docs/concepts/next-gen-ui/` (`DESIGN.md` "First run: setting up Athena"). Decision: ADR 0090.

## What it does

With no engine Athena can run and no Skip, the app opens at `#setup/engine`. Settings' "Show the welcome
again" opens it too; nothing already set changes.

- **One question at a time, Athena's blueprint behind it.** The question stands mid-stage and the parts
  it fills stand beside it, wired to Athena. A hovered option previews into its part; an answer lands
  there, and "Show" puts the blueprint forward to see it. B gives the blueprint the whole stage, and the
  pill (or B again) brings the question back. Digits pick an option, Enter takes the main button, and a
  part opens its details on a click (L1), a record from those details (L2).
- **Every question can be decided for you.** "Decide for me" takes the suggestion, "Not sure yet" takes
  it and lists it under Revisit later on the summary, Back returns one question, and each phase can be
  skipped. Details explain each question.
- **Engine (required).** Which account she thinks with, a provider (Anthropic, OpenAI) by how you pay
  (a plan you sign in to, or a key). A cell the daemon cannot offer shows its reason. A plan signs in
  through its program; a key is kept in the keystore and never shown again; a key asks for one monthly
  cap over every project. The first call is tried and its record opens. The trusted frame signs the
  choice before anything is stored.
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

## Verified

- `lumen/setup/setup.test.tsx`: the greeting, the engine matrix with a planned cell and its reason,
  Decide for me, B and the pill, hearing through the tone, stored once in the voice, with the system
  service planned, voice's
  download with its size, the summary's Revisit later; the accounts `GET /connectors` lists (one it does
  not list says so), Slack's token, Slack's examples read by adding Slack to the twin, WhatsApp's import
  (who is in the chat, then the person's own messages), an export the daemon refuses.
- `main/firstRun.test.ts`, `main/App.test.tsx`: the first run opens the setup, Skip keeps it shut, a
  signed engine step keeps it shut; Settings' Show the welcome again opens it ([lumen-settings.md](lumen-settings.md)).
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

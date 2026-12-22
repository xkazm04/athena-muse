# Lumen - the main window

Built 2026-12-21 (the port's wave 0, the shell); every other page joined it on 2026-12-22 (wave 2, the
places). Design: the Lumen prototype in `docs/concepts/next-gen-ui/` (`DESIGN.md`, `PORT.md`).
Decisions: ADRs 0085 (the shell in the booted app), 0086 (palettes over one token layer), 0087 (the
locale layer and logical properties), 0088 (the responsive stage and the 1280 × 720 minimum), 0099
(Lumen replaces the old shell).

## What it does

The main window is Lumen after boot. A project opens at `#p/<id>/<phase>`; home, every project, a
project's own page, memory, her book and the chores are its places ([the places](lumen-places.md)).
The twins ([twins in Lumen](lumen-twins.md)) and Settings ([Settings in Lumen](lumen-settings.md)) are places of their own; nothing draws in the older frame any more.

- **The bar.** Athena's brand and seal (resting, working while she answers, waiting while a card waits).
  The person's projects, the open one named, the rest by name or, when the rail would not fit (or her
  replies stand in the header), by coloured dot that shows its name as a tag while hovered or focused from
  the keyboard and is labelled with it all along, and "N more" beyond five, ending with All projects; with none, Start a project. Chips:
  Simulated whenever the engine is scripted, Setup, Blueprint, Replies (where her replies appear), Look
  (only on the setup) and Pages: the twins, devices and Settings.
- **The stage.** A head with the project and phase, the question the stage answers, its tools and
  sources, and the stepper: 1 Build-up, 2 Use, 3 Develop, bound to the project's phase (B, U, D), then
  Its page, the project's own page.
  Below it, panels on a twelve-column grid in layers: L0 the overview; L1 one panel over the stage with
  the breadcrumb "Overview › Name" and a column beside it; L2 a record in that column. Escape steps back
  one layer. Every panel reserves a dashed outline before its data arrives, and says reading, empty,
  refused (with Try again) or partly shown. A name cut short by its box (a panel's name in a narrow
  panel, the sheet's title, a setup node's words, a place's two-line clamp, the place intake's own floor,
  a twin's purpose) keeps its whole as the tooltip (the parity walk).
- **Use, live.** The project's report from the daemon, each part a panel in three layers, drawn by the
  Use workspace ([lumen-use.md](lumen-use.md)). An empty report offers "Ask Athena to arrange it"; a
  project that keeps no records says so.
- **The build-up** is built: one sentence becomes a project, question by question, beside a blueprint
  that redraws ([the build-up](build-up.md), ADR 0092).
- **Develop** is built: the outcome from what a project holds, then grow, reuse or close under one
  signature ([projects](projects.md), ADR 0094). **The setup** is its own stage: [the setup](lumen-setup.md).
  **Settings** is a place of its own at `#settings/<item>`, in the person's palette: [Settings in Lumen](lumen-settings.md).
- **The dock.** The question box (`/` focuses it) streams her turn from `/run` with the project's id;
  suggestions above it, whole chips only; Alt and click on the stage adds a thing to the question.
  **Talking** ([voice](voice.md), ADR 0096): the microphone in the box, or the hold key alone (Right Ctrl by
  default), records while held, shows a level meter and puts her transcript of it in the box, never
  sent. Off, not downloaded (with the size and Download), downloading, listening, writing it down and
  refused each say so in a strip where the suggestions stand; Escape cancels. On the ChatGPT plan a
  Conversation switch, off at each start, says what it costs before anything goes to OpenAI.
- **Her words read out** while speaking is on: each reply as it settles, never the question, the sheet,
  a card or a draft, with quotes, code, addresses and keys held back and marked; Stop and Read again
  beside her name; one voice at a time.
- **Her replies,** in one of three places behind the Replies chip: Floating (default) beside what she
  looks at while she speaks, its whole line read (seven lines, then it scrolls), coming to rest in the
  dock's first cell beside the question box when finished, after a while and at once when a panel or the
  sheet opens, its whole line read there too, in whole lines (the cell's height floored to them; the last
  line shown is never cut through, the rest scrolls); Header, an island in the bar that opens over the head, never
  past it; Corner, three lines in the dock
  with the whole reply as a tooltip. Her lens and caption
  show where her attention is (near the window's edge the caption turns to the lens's other side, so it
  is read whole); threads tie a claim to its evidence.
- **The trusted frame.** The dock's card counts what waits for a signature in this project, the first
  card's title on two lines at most (whole in the card's tooltip and on the sheet); the sheet
  lists the waiting cards with their fields (a structured value, such as a record's body, as its own
  fields, every key and value as signed, in order, nothing cut), a twin's draft editable, what was checked, and Simulated
  where her words came from a scripted engine. Holding the button signs (`/decisions`); Decline runs
  nothing; a receipt says what happened, and a refused signature says why beside the button, however
  long the card. The sheet keeps its warm dark in every palette. A card's
  title and the action it signs read in the reader's language where the daemon filed them as codes
  (her turn's brief, forget and apps, her browser's hands, a twin's sends and notes, and who asks around
  an outside agent's card); a name, an address or a value inside one reads as written.
- **Looks and languages.** Lumen, Pearl and Dune for the setup; projects keep Lumen, each in its own
  tint: on a project's phases, its page and its memory the accents are the project's, from its hue (the
  hue its dot in the bar carries), as the prototype tints Relay cyan, Eldervale amber, Papertrail violet,
  Forma magenta and Vinohrady green. English or Arabic
  is chosen in the setup's Look menu, Arabic labelled a draft (`locale.ar.draft`). The locale sets
  `lang` and `dir` on the window: under Arabic every word reads Arabic, the frame mirrors whole, figures
  keep Western digits, data keeps its own direction, and she answers in Arabic
  ([Arabic](arabic.md), ADR 0089).

## Decisions

- **A finished floating reply rests in the dock's first cell** (the polish track, 22 December 2026). The
  prototype folds it to one line above the suggestions, over the panels' bottom padding. In the port the
  panels reach the dock at 1280 × 720 and 1366 × 768, so that line covered them, and one line cut her words
  ("I suggest: Reuse. Expenses arrive every month; …"). It now rests where the Corner placement stands,
  beside the question box, its whole line wrapping to the cell's height and scrolling past it; it rests
  even while the lens still marks what she pointed at, so the bubble covers a panel only while she speaks.
  Hovering it no longer opens it (its words are already whole); her next reply opens it again. For the
  owner to confirm: it differs from the prototype's fold.
- **The header's island, open, ends above the panels** (the polish track). Closed it stands inside the
  bar at every stage, 1280 to 1440 wide, in English and Arabic, touching no other item of the bar
  (measured). Open, as in the prototype, it drops over the stage's head while she speaks and for a moment
  after; it no longer opens past the head (eight lines reached the panels), and a longer reply scrolls in
  it, shown in whole lines (the parity walk). For the owner: it still covers the head's stepper and tools at 1280 and 1366 while open.

- **A project's own tint** (the differences track, 22 December 2026; the owner approved the parity walk's
  difference). "Projects keep the default look" (DESIGN.md, Looks for viewers in the UAE) now reads: the
  palette stays Lumen, the accent is the project's. The frame carries `data-tint` and the project's hue on
  its phases, its page and its memory, never on the setup, Settings, the twins or home; `palettes.css`
  turns the hue into three tokens per palette (`--lm-tint`, `--lm-tint-2` 40 degrees on for the gradients,
  `--lm-tint-deep` for the aurora's glow) and sets the accents from them. The prototype picks a second
  accent per scene by hand (Relay's violet, Eldervale's coral); one rule from the hue stands in for it.
  Each palette's lightness is fixed so any hue reads at least as well as the palette's own accent, up to
  AAA: on Lumen's night 7.38:1 or more (its cyan reads 13.3 to 13.8:1), on Pearl's daylight 4.86:1 or more
  (its bronze reads 4.40 to 4.82:1), on Dune 7.58:1 or more. The bar's dots keep their colour (the owner
  kept them as they are), and the sheet its warm dark. The showcase gives its five projects the
  prototype's hues (189, 32, 256, 342, 89).
- **A structured body on the sheet** (the differences track, 22 December 2026; the owner approved the
  parity walk's difference). A card's arguments showed at most four, each cut to 140 characters of JSON,
  so Vinohrady's commitment read `{"promised_by":"You",...` and lost its end. Each argument now shows
  whole: words as words, a figure or a yes or no as JSON writes it, a list as its items in order, and an
  object as its own fields, named by their keys as signed (never reworded), to any depth; the sheet
  scrolls rather than cuts. The prototype shows the message as prose; the keys stay the wire's, since
  the trusted frame shows exactly what is signed.

## How it works

- `apps/desktop/src/lumen/shell/`: the shell (`LumenShell.tsx`, `Bar`, `Head`, `Panel`, `Dock`, `Voice`,
  `Sheet`, `keys.ts`, `attention.ts`, `turn.ts`); its API for the stages is in
  [the shell's README](../../apps/desktop/src/lumen/shell/README.md).
- `src/lumen/stages.tsx`: who draws each stage; the places register theirs from `src/lumen/places/`.
- `src/lumen/theme/`: tokens, the three palettes, the faces (Geist, Geist Mono, Instrument Serif, Noto
  Kufi Arabic; SIL OFL 1.1, licences beside the files in `lumen/fonts/`).
- `src/lumen/locale/`: `t()`, the English and Arabic catalogs (`en.<track>.ts`, `ar.<track>.ts`),
  `applyLocale`, and every Intl formatter (`format.ts`); `scripts/locale-missing.mjs` lists the keys
  Arabic lacks.
- `src/lumen/prefs.ts`: the palette, locale and reply placement, read from the settings once the contract
  carries them, kept in the window until then.
- `src/lumen/voice/`: talking in the dock and her words read out ([voice](voice.md)).
- A new stage clears the layers, the threads, the lens and the last turn in a layout effect, before the
  stage's own effects run, so a stage that opens what its address names (her book's costs, a chore) keeps it.
  When the focused thing went with the old stage, the frame takes and drops the focus there, so Tab starts
  again at the bar (brand, projects, chips), then the stage, then the dock.
- The main window's minimum is 1280 × 720.

## Verified

- `lumen/shell/shell.test.tsx`: a project opening with its report's parts as panels, the rail and the
  stepper; reserved outlines, a refusal with its retry, an empty report arranged on request; a project
  with no records; L1 and L2 and Escape back; the sheet's card, its checks and Simulated, signing only on
  the hold; a question streamed into the bubble with the project's id, another turn's words refused; an
  unreachable turn's reason; the three reply placements kept on this computer; the Look chip only on the
  setup; B, U, D and `/`; Tab starting at the bar again after the focused thing went with its stage, and a focus
  on the bar kept; every project in a rail of dots labelled with its name, and the name shown on hover
  and keyboard focus; `#lumen` and a project that is gone; the Pages menu (twins, devices, Settings)
  and the stepper's Its page; `lang` and `dir`. The places have their own tests ([the places](lumen-places.md)).
- `lumen/shell/shell.test.tsx` (the sheet): a record's body as its own fields, every key and every value
  of it (a long sentence, a figure, false, null, an empty string, a list, a nested object) on the sheet
  whole and in the body's order, no JSON of it.
- `lumen/shell/attention.test.ts`: the caption after the lens and below it where it fits, turned at the
  window's end edge in either reading direction, above the lens near the foot.
- `lumen/shell/panel.test.tsx`: a panel's body keeps its own state from empty to ready to partial and back,
  the empty words before it (the body stands in one slot in every one of the three).
- `lumen/shell/hold.test.tsx`: a hold whose action was refused can be held again; one whose action
  answers nothing stays done until its caller arms it.
- `lumen/voice/voice.test.tsx`: hold to talk and every state, her replies read out, conversation on the
  ChatGPT plan ([voice](voice.md)).
- `lumen/locale/catalog.test.ts` and `lumen/gates/formatters.test.ts`: the Arabic catalog against the
  English one, and no formatter or list join outside the locale layer (ADR 0089).
- `lumen/gates/tint.test.ts`: a project's tint at every one of 360 hues against each palette's
  backgrounds and the ink set on it, at least the palette's own accent's contrast up to 7:1; the accents
  set from the tint tokens; the dots' own colour unchanged. `shell.test.tsx`: the frame tinted on a
  project's stages, with its hue, and not on the setup.
- `lumen/gates/sheets.test.ts` and `lumen/gates/literals.test.ts`: every sheet's tokens, floor, colours,
  layers, scope, reduced motion and logical properties; no English typed into Lumen's JSX.
- Driven in Chromium against a scripted daemon on a simulated music channel project at 1280 × 720,
  1366 × 768, 1440 × 900 and 1920 × 1080: the report's parts, L1, L2, a question that filed a card, the
  sheet and its signature, the three reply placements, the setup in all three palettes, Arabic's
  mirrored frame, and Develop. No text under 12 px, nothing clipped or overlapping, no console error,
  no request beyond loopback.
- The polish walk (22 December 2026, Chromium on the showcase daemon at 1280 × 720 and 1366 × 768, and
  1920 × 1080 for the reply placements; once more in Arabic, right to left, at 1366 × 768): the stage's
  title no longer overflows its box (before: by 2 px on every stage; after: 0 px, the words where they
  stood); `#athena/costs` on a reload focuses what it cost (before: nothing focused); Tab after a click
  that changed the stage goes brand, then the projects (before: into the new stage); a finished reply rests
  in the dock's first cell over no panel (before: a one-line fold over the panels by 12 to 28 px, its line
  cut); the open header island ends 19 px or more above the panels; a two-line signature title cut nowhere;
  a dot's name shown on hover and keyboard focus inside the window. No console error, no request beyond
  loopback, no text under 12 px. The Corner's three-line cut (its whole reply in the tooltip, as designed)
  is the only text the walk's checker counts past the window's foot. The golden walks 1, 2, 3 and 8
  (`scripts/golden/run.py`, scripted engine, Simulated) before and after: cut text 1, 4, 2 and 6 per path
  before (her folded line, the Ready card's caption), 0 after; the caption past the window's edge, 0 after.

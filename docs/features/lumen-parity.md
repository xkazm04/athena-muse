# Lumen parity - the ported app beside the prototype

Walked 2026-12-22 (the port's parity track). Reference: the Lumen prototype
(`docs/concepts/next-gen-ui/lumen/index.html`), its spec `DESIGN.md`, the plan `PORT.md` and the test set
`FRAMEWORK.md`. The shell it walks: [Lumen](lumen.md); the stages: [Use](lumen-use.md),
[the build-up](build-up.md), [the setup](lumen-setup.md), [the places](lumen-places.md),
[Settings](lumen-settings.md), [twins](lumen-twins.md).

## What was walked

The app (Vite on the showcase daemon, scripted engine, every word Simulated) and the prototype (served
as a static page) side by side in Chromium, at 1280 × 720, 1366 × 768, 1440 × 900 and 1920 × 1080, the
same project open in both:

- **Setup:** hello, engine, tone, twin (gone since 2026-12-30), ready, and the Look menu.
- **Build-up** (its picture questions went with [ADR NEXT-up](../adr/NEXT-up-every-question-is-asked-in-words.md); what this page says
  of pick, calibrate, sort and place is how it was): a question card in each intake (interview, pick, calibrate with its samples, sort,
  place with its map), the blueprint whole, the Ready card with the blueprint in its wing. Build-ups were
  started on the showcase daemon from the golden walks' sentences.
- **Use,** for each showcase project (Relay, Eldervale, Papertrail, Forma, Vinohrady): L0, L1 on one
  panel, L2 on a record, the sheet with a card to sign, the dock and its suggestions, and each reply
  placement: Floating while she speaks and at rest, Header and Corner.
- **Develop** (Papertrail): her outcome while she speaks, the outcome, the three paths, Grow.
- **Places:** home, projects, a project's own page, memory, her book and its costs, the chores (since taken out).
- **Settings:** Look, engine and voice.
- **Twins** (the overview is gone since 2026-12-30, ADR 0210)**:** the overview, empty on the showcase daemon and full over the twins' generated fixture
  (`lumen/twins/fixture/`, its `GET /twins` answered from it in the browser).

On every scene a checker measured text under 12 px, text cut (clipped, an ellipsis or a clamp, with or
without a tooltip, and a line cut through at a scroll's edge), text outside the window, text over other
text (a layer stacked on purpose excluded: the lens, a pop-over, the bubble while she speaks, the sheet,
L1 over the panels), console errors and requests beyond loopback. Screenshots of both, composed side by
side, were judged by eye: hierarchy, spacing rhythm, type scale, colours and states. The keyboard and
reduced-motion walks signed three cards (Relay's, Vinohrady's and Forma's first), so the dock's card and
the counts differ in the screenshots taken after them (1440 and 1920 after the fixes, Pearl, Arabic).

## Numbers

284 scenes × sizes before the fixes; the same after.

- **Text under 12 px:** 0 everywhere, before and after.
- **Requests beyond loopback:** 0 everywhere.
- **Console errors:** 0, except two kinds the app does not cause by mistake:
  - Eldervale's Use, 2 per visit: `GET /spaces/{id}/workspace` answers 404 for a project that was not
    built up, which is the daemon's documented answer; the browser logs every 404 (twice in a dev build,
    whose effects run twice).
  - Settings, per item: `/devices`, `/devices/overlay` and `/devices/events` answer 404 because the
    showcase daemon runs without the peer routes (`--no-peer`). (Settings no longer asks for a WhatsApp
    sign-in, which always answered 501.)
- **Fixed** (one commit each, with a test):
  - The finished floating reply at rest in the dock's first cell showed its last line cut in half:
    68 px for 18 px lines (3.78 lines) at 1280 × 720 and 1366 × 768, every showcase project and
    Develop's suggestion. After: 54 px, three whole lines, the rest scrolling; 72 px (four) at
    1440 × 900 and 36 or 54 px at 1920 × 1080, as before.
  - The open header island showed its last line cut (5 px of 18) at 1280 × 720 for every project and
    for Vinohrady at 1366 × 768. Its height now ends before the first line it would cut, measured from
    the lines themselves (her line "You: ..." is smaller than hers): 93 px at 1280 × 720, no line cut
    at 1280 or 1366.
  - The Ready card's blueprint wing at 1280 × 720 cut its five workspace tiles to slivers of about
    12 px, their names clipped. After: every name whole at the four sizes; the wing scrolls to what you
    get at 1280 × 720.
  - Five names cut with no way to read them whole at 1280 × 720 (a memory page's panel name, the sheet's
    title, two setup nodes' words, the chores' two-line clamp) now keep their whole as the tooltip; so
    do the place intake's mark on the person's floor and a twin's purpose in its card (1366 to 1920
    wide).
- **Cut text, before → after** (counted over the 71 scenes at each size; a line cut at a scroll's edge
  counts as cut; the rest of what scrolls is reached by scrolling):

  | Size | Lines cut at a scroll's edge | Cut with no tooltip | Cut with its whole as the tooltip |
  |---|---|---|---|
  | 1280 × 720 | 31 → 19 | 25 → 14 | 75 → 83 |
  | 1366 × 768 | 23 → 16 | 17 → 13 | 53 → 55 |
  | 1440 × 900 | 11 → 11 | 15 → 14 | 73 → 74 |
  | 1920 × 1080 | 3 → 3 | 34 → 25 | 26 → 35 |

  What is left without a tooltip is the checker's own artifacts (below): the head's accent word, the
  Corner's three lines (whose whole is the tooltip of the line around them), a "+N more" in a panel not
  on screen, and street names at a map's edge in the place intake, as a map cuts them.

## Scene by scene

"Matches" means the same hierarchy, rhythm, type scale, colours and states as the prototype, by eye;
"scrolls" means a list or card that holds more than the window and scrolls, its last row cut at the
scroll's edge, as designed.

| Scene | 1280 × 720 | 1366 × 768 | 1440 × 900 | 1920 × 1080 |
|---|---|---|---|---|
| Setup: hello, tone, twin | matches; node words cut, now with tooltips | matches | matches | differs: the prototype scales up |
| Setup: engine | differs: the matrix scrolls (1.5 rows of 3 in view) | differs: the "Later" row cut under "I suggest" | matches | differs: the prototype scales up |
| Setup: ready | differs: summary scrolls (2 of 3 rows) | differs: summary scrolls (2 of 3 rows) | matches | differs: the prototype scales up |
| Setup: Look menu | matches | matches | matches | matches |
| Build-up: interview, calibrate, sort, place | matches; card scrolls | matches | matches | matches |
| Build-up: pick | scrolls: "I suggest" cut at the card's foot | matches | matches | matches |
| Build-up: blueprint whole | matches | matches | matches | matches |
| Build-up: Ready card | fixed (wing tiles); steps scroll | matches | matches | matches |
| Use L0 (each project) | matches the shell; differs in figures (owner) | same | same | same |
| Use L1, L2 | matches | matches | matches | matches |
| Use: sheet | fixed (title tooltip); differs: raw body | differs: raw body | same | same |
| Use: Floating speaking | matches | matches | matches | matches |
| Use: Floating at rest | fixed (whole lines) | fixed (whole lines) | matches | matches |
| Use: Header | fixed (whole lines); covers the head (owner) | covers the head (owner) | matches | matches |
| Use: Corner | matches (three lines, whole in the tooltip) | matches | matches | matches |
| Develop: speaking, outcome, paths, Grow | matches; memory list scrolls | matches | matches | matches |
| Places | matches DESIGN.md (no prototype); memory, chores fixed (tooltips) | matches | matches | matches |
| Settings: Look, engine, voice | matches DESIGN.md; engine list scrolls | matches | matches | matches |
| Twins: overview | matches DESIGN.md (no prototype) | matches | matches | matches |

## Keyboard

At 1366 × 768 on 16 scenes (Use for Relay and Forma, L1, the sheet, the setup's engine and ready, a
build-up's interview, pick and Ready, Develop, home, a project's page, her book, the chores, Settings'
Look and the twins): Tab goes bar → stage → dock on every one (the sheet after the dock when it is open;
in Develop her reply bubble is a stop between the stage and the dock), every control on screen is reached
(0 missing of 19 to 99 per scene), and each stop draws its focus (the question box through its field's
ring). B, U and D move between the phases, `/` puts the cursor in the question box and a typed b stays a
letter there; Escape steps back L2 → L1 → L0, closes the sheet (focus back on its card) and a pop-over;
in a build-up B opens the blueprint whole and Escape brings the question back. A hold signs with Enter
held 1.6 s (Relay, 2 waiting before, 1 after, its receipt on the sheet) and with Space held (Vinohrady,
the same); a press of 250 ms signs nothing.

## Reduced motion

With `prefers-reduced-motion: reduce` at 1366 × 768, every running animation and transition sampled
every 50 ms for 1.5 to 6 s on 20 moments (the setup's hello, its first question and an answer; a
build-up's question, an option hovered, B; pick; Use, L1 and back; her answer to a question; the dock's
card pulsing as a filed card does; the sheet; Develop while she presents; home, her book, Settings and
the twins): 0 on every one. Her words stand whole at once (0 of 148 samples with words held back), and a
hold signs on its first frame (Enter down for 60 ms signed Forma's card).

## Pearl

At 1366 × 768 with Pearl chosen (16 scenes: the setup's engine and Look menu, Relay's L0, L1, sheet and
reply while speaking and at rest, Vinohrady's L0, every place, Settings' Look): the setup and Settings
wear Pearl (ivory, sea teal, bronze; the setup's Arabic beside the English), and Use and the places keep
Lumen, as decided ("projects keep the default look"). No text under 12 px, no text outside the window
beyond the checker's L1 artifact below, the resting reply in three whole lines (54 px), no request beyond
loopback; the console errors are Settings' known ones.

## Arabic

At 1366 × 768 in Arabic (16 scenes, one or more per group: the setup's engine; a build-up's interview and
Ready card; Relay's L0, L1, sheet and reply while speaking and at rest; Develop while she presents, the
outcome and the paths; home, projects and a project's page; Settings' Look; the twins): the frame mirrors
whole (the bar's brand at the right, the dock's card at the left, the blueprint's wing at the left), the
resting reply rests in the dock's first cell at the right in three whole lines (54 px), the open wing
keeps every name whole, no text under 12 px, no request beyond loopback. The scripted engine answers in
English, which reads whole in its own direction inside the Arabic frame. Settings' Look logged 9 console
errors (the same 501 and 404s as in English, the device routes asked once more).

## The checker's own artifacts

Counted by the checker but not on screen, each confirmed on the screenshot: a word of the head's title in
the accent colour reported clipped by a fraction of a pixel; text inside a two- or three-line clamp
reported past the window or over a neighbour (its hidden lines still have boxes); a title cut with an
ellipsis reported over its subtitle (Papertrail at 1920 × 1080, 53 × 17 px, its words in fact cut
before the subtitle); L1's "Hold to take it off" reported outside the window (it stands at the foot of
the column, which scrolls).

## Differences for the owner

Each is a matter of taste or of a decision already pending, judged on both screenshots side by side.

- **Each project's own colour.** Built (approved; the differences track): a project's stages wear an
  accent from its hue, in each palette, at least as legible as the palette's own accent
  ([lumen.md](lumen.md), Decisions). Was: the app kept Lumen's cyan for every project.
- **Use's figures.** The prototype draws each project's own figures (a critical path, a map, photos, an
  evidence matrix); the app draws the report's parts as they are, and a built-up project's panels wait
  for data with their outline ("Will show ..."). Building figures for built-up panels is the owner's
  pending decision.
- **The bar's projects.** The prototype names every project with its role; with five projects the app
  shows dots with counts and names the open one (the polish track's rule).
- **The stage's head.** Built (approved; the differences track): the daemon names the question's key
  words (`question_key`, a plan's `title_key`), the head accents them, isolated under Arabic, and its
  line of facts reads the project, its role, the day and its counts ([lumen-use.md](lumen-use.md),
  Decisions). Was: the project, phase, panels and version, and the question without an accent.
- **The sheet's body.** Built (approved; the differences track): a structured body shows as its fields,
  labelled by its keys and in order, every value whole ([lumen.md](lumen.md), Decisions). Was: raw JSON,
  cut at 140 characters (Vinohrady's commitment).
- **The setup at 768 px tall and less.** Built (approved; the differences track): "Why I ask" on one
  line, the option's second line hidden from sight, the card's spacing given up, no type size changed;
  the engine's matrix and the Ready summary fit whole at 1280 × 720 and 1366 × 768
  ([lumen-setup.md](lumen-setup.md), Decisions). Was: both scrolled inside the card.
- **The setup at 1920 × 1080.** The prototype scales its stage up, its type with it; the app keeps its
  type sizes and spreads the stage, so the setup's card reads smaller in a wider field (ADR 0088: laid
  out at the window's own size). Recommendation: keep; a larger type scale is the Look's own setting.
- **Develop's lens.** Built (approved; the differences track): while she presents the outcome the lens
  stands at the end of the headline, as the prototype's does ([projects.md](projects.md), After delivery,
  Decisions). Was: right of "OUTCOME", over the first letters of its subtitle.
- **Develop's memory.** Built (approved; the differences track): What I'll remember lists her decisions
  first, each answer of the signed build-up worded as a decision with a switch, the signed cards and
  the rules with a lock, then the facts, and the conversation as one switch ([projects.md](projects.md),
  The review at delivery, and After delivery, Decisions). Was: the conversation's exchanges as the
  daemon words them ("Person: ... Athena: ..."), struck through while switched off.
- **Header placement.** Open, the island covers the head's stepper and tools at 1280 and 1366 (already
  the polish track's owner item).
- **The build-up's first question.** Built, and gone again with the picture questions (ADR NEXT-up): the plan's questions of
  the intake's own kind lead, as the prototype starts with them ([buildup.md](buildup.md), Decisions).
  Was: the outcome first in calibrate, the scope first in place (pick and sort led already).
- **Replies pop-over and the sheet.** With the sheet open, the Replies pop-over draws under it: the
  trusted frame stays on top.

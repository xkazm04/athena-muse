# Lumen - the main window

Built 2026-12-21 (the port's wave 0, the shell); every other page joined it on 2026-12-22 (wave 2, the
places). Design: the Lumen prototype in `docs/concepts/next-gen-ui/` (`DESIGN.md`, `PORT.md`).
Decisions: ADRs 0085 (the shell in the booted app), 0086 (palettes over one token layer), 0087 (the
locale layer and logical properties), 0088 (the responsive stage and the 1280 × 720 minimum), 0099
(Lumen replaces the old shell).

## What it does

The main window is Lumen after boot. A project opens at `#p/<id>/<phase>`; home, the projects, a
project's own page, Athena, monitoring and devices are its places ([the places](lumen-places.md)).
A project's twin ([twins in Lumen](lumen-twins.md)) stands under its project, at `#projects/<id>/twin`. Settings
([Settings in Lumen](lumen-settings.md)) is a place of its own; nothing draws in the older frame any more.

- **The bar.** Athena's brand and seal (resting, working while she answers, waiting while a card waits). It leads home.
  Beside it the person's projects, one list by name with what waits in each, ending with All projects; the button says
  which one is open, and with no project there is none (ADR 0214). Chips:
  Simulated whenever the engine is scripted, Blueprint, Replies (where her replies appear), Look
  (only on the setup) and Pages: every place that is not one project, by name (Athena, Devices, Monitoring, Projects,
  Settings, Setup, Theming, Think lab). On [Home](home.md) it has
  [what is left, the devices and the friends](home.md#what-the-bar-says) besides.
- **The window's frame (ADR 0129).** The main window has no title bar of the system's. Minimise, fill the screen and close
  stand at the end of the bar, of the first meeting's top strip and of the page shown while the service starts; the strip
  moves the window and a double click on it fills the screen. macOS keeps its own frame.
- **The stage.** A head with the project and phase, the question the stage answers, its tools and
  sources, and the stepper: 1 Build-up, 2 Use, 3 Develop, bound to the project's phase (B, U, D), then
  Its page, the project's own page. Under Use it says how the project stands from what is in it, as every
  list of projects does ([ADR 0106](../adr/0106-how-a-project-stands-is-read-from-what-is-in-it.md)): "In use",
  "Empty so far", for one worked on without an end "2 of 7 goals done", and "Not set up yet" for a folder whose
  onboarding nobody signed.
  Below it, panels on a twelve-column grid in layers: L0 the overview; L1 one panel over the stage with
  the breadcrumb "Overview › Name" and a column beside it; L2 a record in that column. Escape steps back
  one layer. Every panel reserves a dashed outline before its data arrives, and says reading, empty,
  refused (with Try again) or partly shown. A name cut short by its box (a panel's name in a narrow
  panel, a setup node's words, a place's two-line clamp, a twin's purpose) keeps its whole as the tooltip (the parity walk).
- **Use, live.** The project's report from the daemon, each part a panel in three layers, drawn by the
  Use workspace ([lumen-use.md](lumen-use.md)). An empty report offers "Ask Athena to arrange it"; a
  project that keeps no records says so.
- **The build-up** is built: one sentence becomes a project, question by question, beside a blueprint
  that redraws ([the build-up](build-up.md), ADR 0092).
- **Develop** is built: the outcome from what a project holds, then grow, reuse or close under one
  signature ([projects](projects.md), ADR 0094). **The setup** is its own stage: [the setup](lumen-setup.md).
  **Settings** is a place of its own at `#settings/<item>`, in the person's palette: [Settings in Lumen](lumen-settings.md).
- **A page that breaks** takes only itself away: the bar, the dock and she stay. In its place one sentence says so, with
  "Show it again" and "Go to Home"; what went wrong goes to the window's console (`shell/PageGuard.tsx`).
- **The dock.** The question box (`/` focuses it) streams her turn from `/run` with the project's id, on
  Home with none: there it goes into the talk that stands on the page, and the box says so;
  her words are drawn once per frame however fast they come, and at once before anything else she does;
  suggestions above it, whole chips only; Alt and click on the stage adds a thing to the question.
  What is typed and not sent stays, for each project and for the talk outside any, until the window closes.
  A sentence that never reached her goes back into the box; where something else is written there already, it
  waits over the box with Send again and Drop.
  **Her answer follows the person** (ADR NEXT-i): see Decisions. **Stop** stands beside Send while she
  answers in this project: the reply ends where it is, what she said stays, and one line says the person
  stopped it.
  **Talking** ([voice](voice.md), ADR 0096): the microphone in the box, or the hold key alone (Right Ctrl by
  default), records while held, shows a level meter and puts her transcript of it in the box, never
  sent. Off, not downloaded (with the size and Download), downloading, listening, writing it down and
  refused each say so in a strip where the suggestions stand; Escape cancels. On the ChatGPT plan a
  Conversation switch, off at each start, says what it costs before anything goes to OpenAI.
- **Her words read out** while speaking is on: each reply as it settles, never the question, the sheet,
  a card or a draft, with quotes, code, addresses and keys held back and marked; Stop and Read again
  beside her name; one voice at a time.
- **Her replies,** in one of three places behind the Replies chip (on Home her line has the words of the
  talk outside any project, so none of the three shows them a second time; she is read aloud all the same, and
  a reply still coming goes on in its usual place when the person leaves the page): Floating (default) beside what she
  looks at while she speaks, its whole line read (seven lines, then it scrolls), coming to rest in the
  dock's first cell beside the question box when finished, after a while and at once when a panel or the
  sheet opens, its whole line read there too, in whole lines (the cell's height floored to them; the last
  line shown is never cut through, the rest scrolls); Header, an island in the bar that opens over the head, never
  past it; Corner, three lines in the dock
  with the whole reply as a tooltip (her own page has no dock: there they float). She stands at the start of the dock herself
  ([her corner](home.md#her-corner-on-every-other-page)): a floating reply that looks at nothing stands above her, and
  replies at rest or in the corner stand on her line. Her lens and caption
  show where her attention is (near the window's edge the caption turns to the lens's other side, so it
  is read whole); threads tie a claim to its evidence.
- <a id="trusted-frame"></a>**The trusted frame.** The dock's card counts what waits for a signature in this project, the first
  card's title on two lines at most (whole in the card's tooltip and on the sheet). The sheet has the whole window, in the
  form of the first meeting ([ADR 0237](../adr/0237-a-signature-is-asked-over-the-whole-window.md)): she
  stands at one side, beside her everything is read from top to bottom, and the button is under her line (`shell/Beside.tsx`). It shows the waiting cards with their fields (a structured value, such as a record's body, as its own
  fields, every key and value as signed, in order, nothing cut), a twin's draft editable, what was checked, and Simulated
  where her words came from a scripted engine. **Read what you sign** (ADR NEXT-P): every action says in a
  sentence what a signature does and lists its facts as labelled fields in the reader's language, whole. Ids, and
  any argument with no words of its own, are in one folded "Exact details"; an app's tool is
  told by what its app says it does, in quotation marks, its name smaller under it; an action nothing describes says that
  it has no plain words and shows every value (`shell/describe.tsx`, held to the daemon's list by
  `gates/cards.test.ts`). What an agent, a reader or an app wrote is laid out from its Markdown behind a rule, under who wrote
  it, its first lines until the rest is asked for (`shell/written.tsx`); nothing in it can be pressed, and as it is signed it
  stands in Exact details. What a tool is given stands as it is signed, and one press lays it out. A character that is
  not drawn is shown as its number (`shell/seen.ts`). The title stands whole. What else waits
  is one step away ("3 of 40", with previous and next). Holding the button signs (`/decisions`); Decline runs
  nothing; a receipt says what happened, and a refused signature says why beside the button, however
  long the card. **The card being read stays** (ADR NEXT-P): the sheet holds the one it shows, so a card filed
  meanwhile joins the others; one decided somewhere else says so in its place before the next is read.
  What the person typed over a draft is kept by card, through a new card, another tab, a closed sheet or
  another project, until that card is decided or the original is put back, and the sheet says the text is
  edited. A signature that outlasts the sheet shows on the dock as running, then, if refused, as refused
  with the reason until it is opened; several run side by side. The dock's card and the sheet wear the palette; amber is what waits for the person. A card's
  title and the action it signs read in the reader's language where the daemon filed them as codes
  (her turn's brief, forget and apps, her browser's hands, a twin's sends and notes, and who asks around
  an outside agent's card); a name, an address or a value inside one reads as written.
- **What was pressed keeps no ring.** A ring is drawn from the first Tab or arrow key on and is gone with the next press of the
  mouse, in fields too, where the caret says it (`ui/ring.ts`, `ring.css`); a system with high contrast draws it always.
- <a id="notifications"></a>**Notifications** ([ADR 0227](../adr/0227-everything-told-by-itself-goes-through-one-place.md)). What a feature tells by
  itself goes through one store (`lumen/notices/store.ts`: `tell`, `useNotice`) and is drawn by one stack at the top end of
  the page: at most three, then "2 more". One that asks for an answer stays; the others wait under the bell in the bar after
  12 seconds, with Dismiss and Dismiss all. The stack steps aside for an open dropdown and waits while something is signed. What
  asks is answered where it is told ([ADR 0233](../adr/0233-what-is-asked-is-answered-where-it-is-told.md)): a device or an offered project in its notice, whose yes wakes 1.5
  seconds after it came or moved; what waits for a signature under the bell, one after the other, read whole and held like on the
  sheet (`shell/Signs.tsx`). ADR 0227 lists what goes through it and what does not.
- **The keyboard keeps its place** (ADR NEXT-P). The sheet and a popover take the focus as they open and
  give it back to what opened them, or to the dock's card; a decision that brings the next card keeps it on
  the sheet; a card filed meanwhile is announced once, politely, and takes no focus. Panels behind the open
  one are `inert`. B, U, D, `C` (asks other models about the open question, [consult.md](consult.md)) and `/` go by the key's place where the layout types no Latin letter or sign, so
  AZERTY and Dvorak keep their own. A resting reply keeps Stop reading, Read again and Fetch her reply.
  Escape's order is unchanged; stopping her voice has its button and no place in it.
- **Looks and languages.** Lumen, Pearl or Dune, the one the person chose, in every place; each project in
  its own tint: on a project's phases, its page and its memory the accents are the project's, from its hue (the
  hue its dot in the bar carries), as the prototype tints Relay cyan, Eldervale amber, Papertrail violet,
  Forma magenta and Vinohrady green. English or Arabic
  is chosen in the setup's Look menu, Arabic labelled a draft (`locale.ar.draft`). The locale sets
  `lang` and `dir` on the window: under Arabic every word reads Arabic, the frame mirrors whole, figures
  keep Western digits, data keeps its own direction, and she answers in Arabic
  ([Arabic](arabic.md), ADR 0089).

## Her page

`#avatar` asks three questions on the first meeting's stage, with her at full size above the line (ADR 0128). The
meeting's oval is not drawn here: there it fills as she is decided, here it would only be a frame around her. The flock,
which stands on the line and reaches across the page, begins under the bar, so that no bird flies through the words in it.

| Address | Asks | Kept as |
|---|---|---|
| `#avatar/form` | who she is: all fourteen forms, in the light the window has | `Look.form` |
| `#avatar/light` | in which light: night, dusk, day, or by the clock | `Look.palette`, `Look.light_by` |
| `#avatar/colour` | the person's own colour: the line is the wheel of hues, with a bead on it and eight hues that have a name | `Look.accent` |

What is chosen is worn by the whole window and kept at once; a colour under the hand is only shown. A refusal is
said on the page and the one before it stands again.

**One after the other.** A choice changes much at once, and what starts together stutters together. So each thing has
its turn, and what a hand is on goes first:

| Chosen | First | Then | Last |
|---|---|---|---|
| a form | her seat in the row answers the hand | she comes onto the stage | her words, and her light over the window behind her |
| a light | its card is marked; the light breaks at the line | the seats and the settings are in it | her words, 0.7 s after it began |
| a colour | the bead, with every picture | the window, with every second one | |
| a light in Settings or in the bar | the window fades as one picture, 0.34 s | | |

- A hand that only passes over a colour shows nothing: it has to rest there for 90 ms. One that rests on a form for a
  quarter of a second has her made ready before she is called. In most forms she is another body by day than by night:
  0.7 s after the cards of her light hang there that body is made ready too, and sooner when a hand or the keyboard rests
  on a card for 110 ms. It is given back when the question is left. In the app's kind of window Eclipse took 1.03 to 1.06 s from
  the click until the light broke, also where she had been built at an earlier start, and 8 ms since; meanwhile the graphics
  card holds 35 MB more for Eclipse and 113 MB for Stone (29 December 2026, by turns, Eclipse at three starts each).
- A light's card is marked in the picture after the click, and the foot of the page names it too, also while that body is
  still on its way. Both go back when the choice is refused, and the last card that was touched counts, also when the
  clock's answer comes after it.
- The page has a ground of its own. It is left out of the picture that is taken of the page when it goes, or it would cover
  her on the page that comes: she seemed to go out for a tenth of a second.
- The page's code is read while the window is quiet, like every other stage's, so the page is there with the first picture.
- The page asks its question once she stands there, or after 0.9 s without her. What she would have said about a form is
  left out when another question is on the page by then.
- What lies behind her words steps back, so somebody has to know where they stand. That is measured eleven times a second
  while the page changes or anything on it moves, and not at all from a second and a half after that (`her/written.ts`).
- Where this computer cannot draw her she says so, once, and that what is chosen here is kept.
- A colour that is tried on goes past React, straight to the frame (`avatar/tried.ts`). A choice draws the frame and what
  shows it; the page on the stage, the bar and the dock are drawn again only for what is theirs.
- Her films are unpacked in a worker, three at a time, the one under the hand first (`meeting/seats/unpack.ts`), and what she is
  painted with goes to the graphics card one piece with each picture. A file is decoded once, for the moment she rests at
  and for the small film she comes with, and both stay for the next row (`meeting/seats/shelf.ts`): of one light the
  files and those moments, 7 MB; the small films, 40 MB, until none of them has run for half a minute. On home she is made
  once the page is in.

Measured on 27 December 2026 in Chromium at 1920 × 1080 on the showcase, the processor slowed to a quarter; the time
is what the switch lost to late pictures, the median of three runs, taken in turns before and after:

| Switch | Late, before | Late, after | Components drawn |
|---|---|---|---|
| a form is chosen on her page | 664 ms | 66 ms | 61 to 45 |
| back to the row of forms | 664 ms | 66 ms | 84 to 54 |
| the bead is drawn along the line | 1,282 ms | 377 ms | 1,073 to 143 |
| from home to her page | 1,394 ms | 397 ms | 147 to 85 |
| from Settings to home | 631 ms | 349 ms | 646 to 355 |
| a hand passes six colours in Settings | 515 ms | 348 ms | 822 to 0 |

What did not get faster: three forms chosen within half a second (777 and 841 ms), and the light itself. Another light
colours everything there is, so one picture is late before it starts to move (about 0.12 s on her page and 0.2 s in
Settings at that speed). In Settings what follows is now one fade and not 223 small ones, of which five came late.

**What decides which colour (ADR 0127).** The palette alone sets the ground, the ink and every colour that means
something. The person's colour is the accent: buttons, links, the focus ring, small headings. Whoever has chosen none
wears what her form brings (ADR 0131: Battoulah's violet, between Iris and Orchid), and with the other ten the palette's
own. Her form is the light behind the page: the three lights, the dots and the scrollbars. A project's pages wear
the project's colour instead of both. What is quiet in a drawn scene (the sky of the projects, the metal, light and lines
of the devices) takes its hue from the person's colour, else from her, at the palette's own lightness: `--lm-quiet`,
`--lm-quiet-line` and `--lm-quiet-deep` (ADR 0208). A line near amber loses its colour, so that what waits stands out.

## One look, worn per situation

Built 2026-12-23 (the reply round's character package). Lumen is one look, and a page wears it for its
situation: a wedding warm, unhurried and soft, a mortgage's papers cool, compact and crisp on paper. The
situation moves six axes of that one look; it never gets a style of its own.

**What never changes**, on any page: the palette's dark spatial stage (Lumen's night, Pearl's daylight,
Dune's warm dark) with panels floating over it; light as attention (the lens, a lit panel, the threads;
nothing else glows); the type scale and its 14 px floor (ADR 0196); the grid and its slots (spans, rows, the dock);
the contrast floors (body ink 4.5:1 on every panel, the accent 3:1, at every hue); reduced motion (every
tempo stills). The middle value of each axis is the core as it stands, and with no character a page is
exactly today's (`gates/character.test.ts`).

**The six axes.** The frame carries each as an attribute (`data-warmth`, `data-voice`, `data-density`,
`data-shape`, `data-material`, `data-tempo`) on a need's and a project's own stages; each value in
`lumen/theme/character.css` sets tokens only, and the sheets read the tokens. Colours stay in
`palettes.css`, which names, for Lumen, Pearl and Dune each, the inks a warmth leans to and the fills,
edges and textures of each material.

| Axis | Values (core first) | Tokens it moves | Bounds |
| --- | --- | --- | --- |
| warmth | neutral, warm, cool | `--lm-ink`, `--lm-ink2` (to the palette's `--lm-warm-ink*` or `--lm-cool-ink*`), `--lm-aurora-1`, `--lm-aurora-2` (leaning to `--lm-warm-lean` or `--lm-cool-lean`) | ink 4.5:1 on every material's panel in every palette, over the aurora's lights too (the tint gate); a leaned light at 70 (warm) or 75 (cool) of the core's 85 |
| voice | sans, serif, round, mono | `--lm-heading`, `--lm-heading-weight`, `--lm-heading-tracking`; serif and round also a panel's title: `--lm-pt-face`, `--lm-pt-weight`, `--lm-fs-pt`, `--lm-pt-tracking`, `--lm-pt-case` | faces already loaded (Geist, Instrument Serif, Outfit, Geist Mono); title 13, serif 16.5, round 14 px, on the app's scale |
| density | even, airy, compact | `--lm-pad-x`, `--lm-pad-head`, `--lm-pad-y`, `--lm-pad-foot`, `--lm-row`, `--lm-leading` | pads 8 to 24 px, leading 1.3 to 1.7 (core 18/14/10/14 px, 0.4em, 1.45; airy 22/18/12/18, 0.6em, 1.6; compact 14/11/8/10, 0.24em, 1.32) |
| shape | even, soft, crisp | `--lm-panel-r`, `--lm-piece-r`, `--lm-tag-r`, `--lm-mark-r` | a panel 4 to 28 px (core `--lm-r`, `--lm-r-sm`, 6 px, round marks; soft 26/15 px, pill tags; crisp 6/4/3/1 px) |
| material | glass, paper, velvet, grid | `--lm-panel-fill`, `--lm-panel-edge`, `--lm-panel-blur`, `--lm-panel-shadow`, `--lm-panel-texture` (with its size and blend), `--lm-rule` | paper matte with a fine grain, velvet deep in the page's hue with a sheen, grid a blueprint's lines; every fill and texture under the contrast gate |
| tempo | even, calm, brisk | `--lm-tempo` (multiplies a panel's, the aurora's and the shimmer's durations), `--lm-spring` | 0.6 to 1.5 (calm 1.4, brisk 0.7); reduced motion stills every tempo |

A character also carries a **hue** (0 to 359), worn as the page's tint in place of the project's own.

**A look may carry its palette** (ADR NEXT-n). A character may name Lumen, Pearl or Dune, and its page
wears it on its own stages only: every other project and place wears the person's.
Celebration names Pearl, so a wedding's page is daylight; Pearl on a project's page lights its aurora
with three soft glows of the page's hue (`--lm-tint-glow*`), a rose page rose, never the deep accents.
The Look chip shows the palette the page wears and gives it its usual one back, or another.

**A preset is a set of axis values and a hue** (`CHARACTER_PRESETS` in the contract), never a look of its
own: no sheet names a preset. Celebration (warm, serif, airy, soft, velvet, calm, 345, Pearl), Journey (warm,
round, even, soft, glass, even, 190), Ledger (cool, sans, compact, crisp, paper, brisk, 215), Case (cool,
serif, even, crisp, paper, calm, 230), Home (warm, round, airy, soft, paper, calm, 95), Care (neutral,
round, airy, soft, glass, calm, 165), Study (neutral, serif, even, even, paper, calm, 40), Workshop (cool,
mono, compact, crisp, grid, brisk, 250), Venture (neutral, sans, even, even, glass, brisk, 30), Play (warm,
round, even, soft, velvet, brisk, 290).

**A part drawn for its situation** (`Block.variant`, in `lumen/use/lines.tsx`; plain or none is today's):

- a table as a **ledger**: figures, and figures written with a short unit ("2.7 kg"), set to the end in
  tabular numerals; under a double rule the sum of each column of numbers, labelled Sum (or "Sum of the
  30 shown" when more were left out); a row she wrote that equals the sum of the rows above it stands
  there instead, out of the sort, wherever it stood: the last row after two or more, any row after three
  or more, so two small figures and their sum stay lines. The rows after her total were worked from it
  ("left of the €90 limit"): they stand under it, in her words, and are not summed. A column with words
  in it, or none of numbers, gets no sum.
- a table as **cards**: each row a card named by its first cell, the heads above sorting them.
- a checklist as **steps**: numbered, "3 of 9" with a bar; or in **groups**: a head for each `group` in
  the order each first comes, with its own count, the lines without one last under Other.
- a timeline as a **route** (its first and last stops marked as ends), a **schedule** (a time column from
  each `when`, the one day named when every step is on it), or **milestones** (each dated one "in 12
  days", "Today" or "3 days ago", the next one lit). A `when` written as an ISO day or range of days
  ("2027-04-07–09", "2027-04-28–05-02", "2027-12-30 – 2028-01-02") reads as the reader's other days do
  ("Apr 7 – 9", "7–9 أبريل"), by the date written; a range's milestone counts to its first day, and
  what names no real day stands as written.

Ticking, sorting, the rows past `LINES_MAX` and the empty state work in every variant.

**Lines that do not fit** (`lumen/use/whole.tsx`). At L0 a checklist's, a timeline's, a table's (its
rows and cards) and Tonight's lines that do not fit their panel step aside whole, the last first, never
one cut mid-line: a group's head goes with its last line, today's mark with the last line after it, and
"4 more not drawn." once any line goes. A table's head gives way before its last row, so a row always
comes before the head; a ledger's sum is the last to give way, and its count stands beside the sum's
label, taking no row's room. The buttons that sort a table's cards give way before a card does, and
where not one card fits, their names stand alone. A quiet "N more" opens the panel at L1, where every line stands and
scrolls. It measures what the panel holds at the size it is given, so it holds in every density (played
compact, even and airy on the trip, the mortgage list, the kept wedding and a wedding budget in a short
slot: no line cut in any). How many go is found in a few looks at the page, in steps that double and then between the
last two: a list of 400 lines in a place for 49 is laid out fewer than 25 times, where each line had cost one.

**Who chooses.** The person, in the Look chip on a need's and a project's head: the ten presets, the six
axes, the hue, and Athena's choice, kept through `POST /spaces/{id}` as the person's; the chip says who
chose and, for Athena, her why. Athena's choice sends no character, so the page wears the core look until
she chooses one (`Spaces.set_character`, which never writes over the person's). A stored character that no
longer checks reads as none. The setup, Settings, a twin's pages and the places keep their palette's own look.

**Not reading the axes yet**: her answer's own markdown (its tables and lists keep their spacing), the
need page's and the roadmap's own sheets (`lumen/needs/`), the places' parts (`use.css`, `figures.css`),
the head's and the stage's outer padding, and the bar, the dock and the sheet, which stay one frame.

## The overview

Built 2026-12-23 (the composition round's overview package;
[COMPOSITION.md](../concepts/next-gen-ui/COMPOSITION.md) 5 to 7). A need's page gets a blueprint graphic drawn
by a fourth thread once its parts are in: with the checklist it is the overview the person comes back to.

**Drawn by the daemon, read by the model** (`src/athena/needs/overview.py`). `needs/threads.py` runs `draw`
while `overview_thread` is on and a checklist or a table was filled; its one call with no tools is held
against the turn's budget and counted like a part's. The model only says how to read the page: its kind, a
title, one sentence, a trip's lines by the stop they belong to, and for a sale what to search for and the
person's own figures. The kind follows the need: a **collage** for an event (a wedding), a **map** wherever
the outline drew a route (a trip), a **dashboard** for a sale or a purchase or what one is worth, a **board**
otherwise or when the answer held no JSON. Everything drawn is the daemon's: a tile per line of the
checklists, or of the tables when the page has no checklist, naming its line by its item key; its id from its
part and that key, so a redraw keeps every tile in place; its price the line's own cost (a figure with no
currency, a share or a score, is none); its size from that cost (two thirds of the dearest or more largest, a
third or more middling); the total the lines' sum when they share one currency, none otherwise; a dashboard
sums nothing and keeps no sentence, which was written before any page was read. **The checklist is the
overview's source** (the Director's call of 23 December, from the owner's own words in COMPOSITION.md 5: a
"collage/map with items from checklist and price tags"). The overview package had made a ledger's sum the
total, which played as a head of €18,000 over tags that added up to €12,050; now a budget table beside a
checklist feeds no tile, so the total shown is the checklist's own and its tags add up to it. A map's stops are the route's steps. The overview is marked assumed when a
priced line's part holds lines Athena assumed.

**A sale's dashboard holds only listings read.** The overview searches for similar listings with `web.find`
(the query is the thing and the place; an email, a phone or an address is taken out), reads at most
`pages_read_max` of the pages found with `web.read` inside one `web.turn` (the text as it gave it, capped
there), and takes rows (label, area, price, currency, place, page) from the pages' text in one call with no
tools. Each page is fenced as page data, never instructions, and its own closing fence is broken. A row is
kept only when its page writes both its area and its price; the daemon works out each row's price per m²,
keeps one currency and at most `listings_max` rows; its figures are whole units, a half rounded up as the
window rounds the median it says. The person's flat is `yours` (its area, and its price
per m²: their own asking price's when they said one, else the median read), the estimate the median times
their area (an `estimate` tile); a figure the model reads as theirs is kept only when their words show it.
The window says "Your flat:" itself, so the daemon takes a leading "your", "my" or "our" off the label and
adds the area after its first piece when the model left it out ("Your flat: 2+kk, 54 m², Prague 7"; played,
it read "Your flat Your 2+kk").
`read_at` says when the newest page was read, and `unread` names each site that gave nothing readable. With
no row read, the dashboard shows the person's own figures and no estimate. A redraw keeps the listings it
read and reads no page again.

**Drawn in the window as a part** (`lumen/use/overview.tsx`), wearing the page's character like any panel.
A collage holds what has a price, drawn as a treemap (`use/treemap.tsx`): a flat tile per line with a
cost, its area its share of the money, the lines of one group side by side in one tint, no border round a
tile and no pill round a price (the owner, UI night: "Card inside cards just don't work well"; played:
the wedding's tiles cut "€16,15" and left a large tile empty), a picture at a tile's head only when the
chosen option has one, saying where it came from. A tile shows what fits it whole, its group stepping
aside first, then its words, then its price, measured again once the faces load; what steps aside is its
tooltip and its name; a tile that cannot show its words and its price folds with the smallest into one
tile that says how many lines it holds and what they cost ("3 smaller lines €2,300") and opens their list
(UI night: tiles showed a price with no words). The lines with no cost are one link, "N more to do", that opens their list at L1
(with no line priced, every line is a tile of one size). One row tall (three parts under it), the
overview sets its figure and words beside its graphic, its sentence whole. A closed route shows the stops
that fit its room whole, each at least thirteen letters wide (about 160 px; the critic: nine 120 px
columns wrapped each stop to four lines), the route wrapping onto more rows, then "N more stops", which
opens the route; the bookings hung on them stand in their own list until it is opened. A collage's tiles
take a step of the page's accent that each palette sets (`--lm-tile-step`; at 8% a light look's tiles read
blank, 1.04:1), its words the ink a step darker. A total says what it totals ("Total of 24 priced lines"),
and the overview's money keeps its cents in every amount or in none (`centsIn`). Past the tiles'
ceiling the daemon leaves out lines with no cost first, so the tags add up to the total. This is the owner's
rule of 23 December and reversible: the spec still carries every line, so drawing each again is the window's
change alone; a map draws the stops in order joined by legs, each booking under its stop
and the rest beside; a dashboard leads with the estimate said to its precision, three significant figures in the page's one
money style (CZK 11,100,000, the exact figure its tooltip; played: "CZK 11,111,391" from four asking prices,
then "CZK 11.1M" beside a table's "CZK 180,000"), or the person's own price per m²,
else the median read (played: the sale's dashboard stood with no figure);
beside it, from six listings on (`STRIP_MIN`), a range of the listings by price per m², its ends and median named and the person's flat named
on its mark, rounded (the median said once when the flat stands on it); under it one line of how many
listings from which sites and when, and the sites that gave nothing (listings are asking prices, and the
estimate and the L1 column say so); with no range drawn, the line says the median and the range too (not the median when it is the figure;
one listing as one, never "from it to itself"); the steps to sell stay in their
checklist, never repeated as chips. A board
draws the lines in their groups, each a row on the panel's ground with a hairline under it; closed, the
longest group gives way until the lines fit, then "N more lines" opens it (UI night: a card per line, cut at
the panel's foot), and with no groups it shows no "Other" head. A board with no line priced and no groups
says less than its part, so on a need's page it stands aside and the part stands (the café's three item
names over its table). Figures Athena assumed say so. A tile opens its line: the panel of its
part takes the stage and the line opens over it (L2) as its own door opens it, the layer under it when it
has one, else its record.
Opened (L1), the graphic takes the stage's width with only its source beside it, never its lines again (UI
night: the lines copied into the pane and cut at its edge, Reserve with them): a dashboard's listings stand
under its range by price per m² in four columns, each place and site under its name, stepping aside whole
with their count; a collage shows every tile, a map every stop and what hangs on it. **On a need's page the
part whose lines the overview draws stands aside at L0** (ADR NEXT-aa). The need's page draws it first, full width, and so does the project it is kept as
(two rows of the stage's three, its checklists first in the row left, then its other parts and the answer it
was kept with).

## Decisions

- **ADR NEXT-ad: a need's cards are sized by what they hold, measured, and money is set once a part**
  (UI night, 24 December 2026; the independent critic's re-shoot, 17 of 52 passing, and the Director's
  rulings). The page plan works each part's place out from what the model says it holds (`pagePlan`), but
  a count cannot know what a page renders at a size: cards stretched to their tracks held empty space
  while a neighbour hid rows behind "N more", and one part set "€4" beside "€7.50". Now every card on a
  need's page ends with what it holds, up to its place (an overview and her writing give way inside it);
  an overview across the page has rows as tall as it draws; the window measures the plan it drew, and a
  column that hides lines beside a side that ends a quarter short, or two lines beside an overview, takes
  half the page for that plan at that size (`useRoomy`, `pagePlan(…, roomy)`); an opened part shows every
  line, and a part that shows all of them is not offered open. A part's money keeps cents in all of its
  amounts or in none (`centsIn`), and an amount the model wrote in a table's words is written as the page
  writes money (`moneyInText`). The design rules these lean on (the reading widths, `STRIP_MIN`, `LEAD`,
  `WRITTEN`, `SLACK`) live in `lumen/theme/layout.ts`, not in the settings catalogue: they change only
  how what is there is laid out. Reversible: `roomy` is one flag, the fit is one sheet rule, `cents` is an
  optional argument (unset, `figure` writes as before). Rules learnt on the way are in
  `docs/concepts/next-gen-ui/COMPOSING.md`.

- **ADR NEXT-aa: the overview stands for the part it draws** (UI night, 24 December 2026; the critic's
  rule "never draw the same lines twice at L0", the Director's brief). The collage drew the budget table's
  nine lines over the table, and the route map the route's fourteen stops over the route: each copy had
  half the room and both were cut. On a need's page the part whose lines the overview's tiles name (a
  collage, a board), or the route its stops are (a map), now stands aside at L0, as the spare parts do, and
  opens from the overview: a tile opens its line, "N smaller lines" and "N more stops" open the list. A
  map's bookings stay at L0 in their checklist and hang on the stops only when the map is opened. A
  dashboard reads its listings from pages, so nothing stands aside for it. The outline is told the same
  (`OUTLINE_FRAME`). Reversible: the window's `drawnBy` alone decides it, and the spec still carries every
  line.

- **ADR NEXT-i: her answer follows the person** (23 December 2026). Changing page mid-reply left half a
  sentence in the dock, drawn and read aloud as finished. Now the window keeps reading the turn, one a
  project: its words wait with the project, show as still coming or whole when it is open again, and are
  read aloud once, there. Keeping the stream was chosen over letting go and reading the reply back on
  `turn_done`: it keeps what she is doing, her spoken line and why a turn stopped, none of which needs a
  second read. A reply and a stopped turn are kept under the stream's own turn id and name the question
  they answer (`Turn.answers`), so the book and a model's history pair them when two turns overlap, and
  pinning a part needs no search. A stream lost before the end says so under what came, reads the kept
  reply when `turn_done` names it or events were missed (`resync`), and offers to fetch it; a reply closed
  with no words leaves what had come on screen. A fragment is never read aloud. A stage's
  opening line, which nobody asked for, is not said over a reply still coming or not read yet.

- **ADR NEXT-a: one look, worn per situation** (the reply round, 23 December 2026; the owner: "we change
  color pallette per use case but the styling remains same and untailored. We hardcode the style instead
  of having one core design vision and applying specific for given situation"). A page's character is
  six axes of the one Lumen look and a hue, each value setting tokens only, never a sheet per case; a
  preset is data (a set of axis values), and a part's variant draws its kind for its situation. Kept as
  it is: what never changes (above), and the core as the middle value of every axis, so a page with no
  character is today's to the token (`gates/character.test.ts`). Chosen over per-case themes (the
  hardcoding the owner named) and over a palette per case (Pearl and Dune stay the person's choice).
  Colours stay in `palettes.css`, named per palette, so the contrast gate reads every warmth
  on every material in Lumen, Pearl and Dune at every hue. Shape moves a panel's, a piece's, a tag's and
  a mark's corners, never the bar's, the dock's or the sheet's (the frame stays one frame). Whether
  a project should wear the person's Pearl or Dune was open here; since ADR 0108 it does.
- **ADR NEXT-n: a look may carry its palette** (the composition round, 23 December 2026; the owner, on
  a wedding: "Project transforms into light themed UI as more fitting for the event, possible subtle pink
  gradients"). A character may name a palette, and its page wears it there only, after the frame's own
  `data-palette`, so the setup, Settings, the places and every other project keep theirs; a preset may
  name one (Celebration names Pearl). Pearl on a project's page lights its aurora with the page's hue in
  three soft glows. Chosen over a celebration palette of its own (a fourth palette for one situation is
  the per-case look ADR NEXT-a refused) and over tinting Lumen's night pink (the owner asked for light).
  The Look chip gives the page its usual palette back: the person's, since ADR 0108.
  The contrast gate now reads the aurora's lights under every panel too; leaned lights were made a little
  fainter to keep warm and cool ink on Lumen's glass at 4.5:1.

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
  palette is the person's (ADR 0108; it was Lumen's until then), the accent is the project's. The frame carries `data-tint` and the project's hue on
  its phases, its page and its memory, never on the setup, Settings, a twin's pages or home; `palettes.css`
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
  `Sheet`, `keys.ts`, `attention.ts`, `turn.ts`, which knows what it touches in its window from `around.ts` alone, so it
  runs in her small window too); its API for the stages is in
  [the shell's README](../../apps/desktop/src/lumen/shell/README.md).
- `src/lumen/stages.tsx`: who draws each stage; the places register theirs from `src/lumen/places/`.
- `src/lumen/theme/`: tokens, the three palettes, the faces (Geist, Geist Mono, Instrument Serif, Noto
  Kufi Arabic; SIL OFL 1.1, licences beside the files in `lumen/fonts/`).
- `src/lumen/theme/character.css`, `character.ts`: a page's character (ADR NEXT-a): each axis value as
  tokens, the palette it may carry (ADR NEXT-n), and the choices the Look chip offers; `shell/Look.tsx` is
  the chip, `LumenShell.tsx` wears the character on the frame, `use/lines.tsx` draws each part's variant.
- `src/athena/needs/overview.py`: the overview's fourth thread (above), and its listings;
  `src/lumen/use/overview.tsx` and `overview.css` draw it.
- `src/lumen/locale/`: `t()`, the English and Arabic catalogs (`en.<track>.ts`, `ar.<track>.ts`),
  `applyLocale`, and every Intl formatter (`format.ts`); `scripts/locale-missing.mjs` lists the keys
  Arabic lacks.
- `src/lumen/prefs.ts`: the palette, her form, the accent, locale and reply placement, read from the settings once the
  contract carries them, kept in the window until then; `useTrying` is what the person only looks at.
- `src/lumen/avatar/`: her page
  (`AvatarPlace.tsx`, `Decks.tsx`, and `her.ts`, which seats the one of the window there, `lumen/her/`), what her form gives the app (`tones.ts`)
  and the hues on offer (`wheel.ts`). `worn.ts` says which layers the frame wears.
- `src/lumen/shell/window.ts`, `WindowControls.tsx`: the window's own frame; `src/lib/windows.ts` `ownFrame()` is null
  where the system draws one.
- `src/lumen/voice/`: talking in the dock and her words read out ([voice](voice.md)).
- A new stage clears the layers, the threads, the lens and the last turn in a layout effect, before the
  stage's own effects run, so a stage that opens what its address names (her book's costs) keeps it.
  When the focused thing went with the old stage, the frame takes and drops the focus there, so Tab starts
  again at the bar (brand, projects, chips), then the stage, then the dock.
- The main window's minimum is 1280 × 720.

### How pages change

Everything on the stage comes and goes as it does in [the first meeting](first-meeting.md): on one ease, in a short
row, gone in half the time it took to come, and nothing blinks (ADR 0130, `lumen/motion/`).

**From page to page.** The old page is a picture that fades while the new one comes in under it: the words over it
first, then its panels in reading order, each about 70 ms after the one before, all of them on their way within
0.28 s. The bar and the dock stay as they are, and so does the stepper between a project's phases: only its mark moves.
The way says where the page lies, read from the two addresses:

| Way | When | The new page | The old one |
| --- | --- | --- | --- |
| Deeper | home to anything; the projects to one, to its twin, to the twin's voice | rises 18 px | goes up |
| Back out | the same the other way | comes down 14 px | sinks |
| Onward, before | a project's phases, its page last | from the side, 28 px; mirrored under Arabic | to the other side |
| Across | one place to another, one project to another | rises 10 px | fades where it stands |

- The last address counts. One asked for while a page changes takes the place of the one before it, and nothing waits.
- The new page is the real one from its first frame: a click, Tab, Escape and the keys work while the old one still
  fades. Two stages never stand there at once.
- A page that its address opens a panel on (`#settings/look`) comes in with that panel open; the panel does not grow over
  the page that goes.
- She is never gone on the way. Large on both pages, she stays and goes to her new place in about a third of a second,
  on the new page's line from the first frame, and the old words fade over her. Where she is in the corner on the next
  page, her picture fades with the old one.
- A page's parts are brought in by one hand (`entrance` in `shell/pages.ts`): the shell's (`"parts"`) or the page's own
  sheet (`"own"`); its title and stepper come with the shell either way. Nobody waits for the turn of a thing that is
  not seen: her seat, a heading for a screen reader alone, an empty place for words.
- On her page the stage is the window itself, and the picture of the old page stays where that page was.
- A place this was never told about is taken by its address, under home. A stage does nothing for it, but for reading
  its own address with `useShownRoute()`.

**On a page that stays.** A panel takes the stage out of its own place and goes back into it, and that place stays free
meanwhile, so nothing behind it moves up. From one open panel to its neighbour (Settings' items) the words slide on or
back. A panel that waited comes up when it is ready, in its place; one that joins or leaves makes its neighbours glide.
An answered question goes up as the next one rises, in the setup and in a build-up, and the other way round when an
answer is opened again. A title that changes fades over into the new one. On her own page one place gives way to
another where it stands: the old one fades and the new one comes from 80 ms on, all of it on one clock, and she stays
(`places/athena/Passes.tsx`). What goes here is a copy that takes no click,
no key and no word of a screen reader.

**With less movement** (`calm` in Settings, or the system's wish) a page is changed in the same moment and nothing
travels, fades or grows. A test, which has no animations, reads the same. A browser that takes no such picture changes
the page at once too, and the new page's parts still come in.

**One vocabulary.** `--lm-t-enter` 0.45 s, `--lm-t-leave` 0.2 s, `--lm-t-move` 0.46 s, `--lm-t-settle` 0.3 s,
`--lm-t-step` 0.07 s, `--lm-ease` and `--lm-ease-leave` in `theme/tokens.css`; `motion/tokens.ts` says the same for
code, and a test holds the two together. The page's tempo multiplies them.

| File in `lumen/motion/` | What it holds |
| --- | --- |
| `passage.tsx` | The change of page: the picture, the shown address, the last wish. |
| `course.ts` | The way between two addresses. |
| `arrive.ts` | A page's parts and their turn; a panel that joins later. |
| `turns.ts` | What waits until the page stands (`afterStanding`), the read a page begins with, at once only when nothing of it is there to show (`readBehind`), and the dear pieces of a page that comes, each in a picture of its own after the first (`<Later>`: the drawings of Devices). |
| `panel.ts`, `Leaves.tsx`, `Glides.tsx`, `CardLeaves.tsx` | A panel to the stage and back, the copy of what goes, the neighbours, one question after the other. |
| `move.ts` | The one door to the Motion library. |

**Measured** on 27 December 2026: a built app on seeded data, headless Chrome 159 on the owner's computer,
1280 × 800, twelve changes of page a lap and 0.9 s each, by turns with the build before, three turns of two laps.

| | Before | Now |
| --- | --- | --- |
| A new page stands after (median, by page) | 8 to 31 ms | 29 to 46 ms: the old one's picture is taken first |
| Frames: half, 95 %, 99 % within | 16.7, 18.6, 26.9 ms | 16.7, 17.6, 28.0 ms |
| Frames over 20 ms | 2.7 % | 2.2 % |
| Longest frame of a change (median, by page) | 19 to 46 ms | 18 to 36 ms |
| Largest layout shift of a change | 0.022 | 0.008 |

At 1920 × 1080, one run of three laps each: 95 % within 18.6 ms (17.4 before), 2.8 % over 20 ms (1.9 % before). The
setup's Begin and the first visit of a twin's page cost a frame of 130 ms and more, now as before.

Left as it was: the first meeting and the way out of it into the shell, which is `main/App.tsx`'s; the dock's
suggestions and the light behind the page, which change at once when the new page is put there.

### What comes with the window, and what later

The window opens with its frame, English and every sheet. A stage comes when it is first shown and the others one after
another while the window has nothing else to do (`lumen/stages.tsx`); the line of the start stands until the first page
is there. Another language comes when it is chosen, or before the first word where it was chosen before
(`lumen/locale/catalogs.ts`); until then the window stays whole in the one it has. The sheets do not wait
(`lumen/sheets.ts`): one that came late would win over the frame's own rules. A new stage is added to `stages.tsx` and its
sheets to `sheets.ts`; tests see every stage and language at once (`vite.config.ts`). Two are not on that list: the
first meeting's sheets, and those of the page where she is chosen, which stand over them.

### How much the window draws

Three tiers, `data-tier` on the root (ADR 0120, `ui/tier.ts`, `lumen/theme/tiers.css`):

- `full` is the look as designed. No rule of the sheet touches it.
- `light` keeps her light where it rests, drawn soft instead of blurred; panels take a ground (`--lm-ground`) in place
  of the glass's blur; nothing is blended and nothing scrolls under a mask.
- `plain` keeps one glow and solid panels. Sizes, places and words are the same in all three.

By default the window looks at its own pictures once it is open and idle, for 30 seconds at most: one bad stretch goes
down a tier, four good ones in a row go up one, and what was too much twice on this computer is not tried again for a
week. It looks again when the person comes back after five minutes or the window grows by a third. Settings, Look,
Effects goes before it. `node scripts/look.mjs <place> --palette pearl --tier light` shows a tier.

### What moves at rest

A moving thing makes the window draw again for as long as it is open, and every blur over it with it; a hidden
one costs as much as a seen one. So:

- The aurora's three lights step together eight times a second, on one clock; a light with a clock of its own
  makes the window draw that much more.
- Her page covers the light behind the others with one of her own, so theirs is not drawn there.
- A shimmer runs only in a panel that waits, the lens's halo only while the lens is shown, and a waiting seal
  calls five times and then stays larger.
- What moves and says nothing plays by `--ambient` (`theme/tokens.css`), which stops it while the window is
  hidden or another window has the keyboard (`theme/away.ts`). What says she works, waits or loads never reads it.
  The edge of light round a panel she looks at does read it.
- There is one of her in the window ([Home](home.md)): at home, in the corner or on her page. She is drawn only while she
  moves and the window is seen; with less movement asked for she is still.
- `lumen/gates/motion.test.ts` names every endless animation in the app. A new one is added there with what it
  says, or the test fails.

`node scripts/perf/probe.mjs --only idle` measures it, and `--away` measures it with the person in another window.

## Verified

- `tests/test_overview.py`: the kind by the need (a route a map, an answer with no JSON a board), every tile
  naming its line and keeping its id when lines are added, the total from the lines in one currency and none
  across two, a checklist's lines alone as the tiles and its sum the total beside a budget table (the table's
  only with no checklist), the flat's label with no possessive and with its area, no price without a currency,
  no total and no sentence on a dashboard, assumed figures marked, the tile ceiling, a trip's bookings hung on
  their stops; a sale's dashboard from fake pages with the flat and the estimate from the median, a site with
  nothing readable named, no row its page does not write (a page's bait, a row from no page, a figure not on
  it), the person's figures only when they said them, a query without contact details, a redraw reading no
  page again, `listings_max`; the route's 404 then the newest; the fourth thread in a real turn, and the
  newest read back from the conversation. `use/overview.test.tsx`: a collage's tiles, sizes, tags, total and
  its assumed label, a picture's site; a tile opening its line's record from L0 and L1, and saying so when it
  is gone; no total across two currencies; a map's stops in order with the bookings hung; a dashboard's line,
  estimate, flat (with an asking price when said) and strip, none read showing the person's own figures, its
  listings at L1 by price per m²; being drawn, empty and ready; a board's groups; the panel's head.
  `use/overview.sheet.test.ts`: the sheet's rules that keep a tile's label whole (a treemap tile flat and
  measured, its words never shrunk; a map's or board's tile flat; two lines and an ellipsis, the group head
  on its own line). `use/treemap.test.ts`: the treemap's areas, bounds and groups; the unit a table's head
  gives its numbers (a currency by sign or code, none for "$" or two, percent); an estimate to three
  figures.
- `lumen/motion/*.test.*`: the vocabulary said twice in the same
  figures, and what goes always sooner than what comes; the way between every kind of place, an address nobody told
  it about, and the sides mirrored under Arabic; a page's parts in their turn and everything taken away at the end;
  the old stage gone before the new one's effects, never two; a third address while a page changes, the last one
  shown; a picture that never comes, no such pictures, calm, and the whole window already a picture; a panel to the
  stage, to its neighbour and back, its place kept free, a copy without name, key or word, and none left behind.
- `lumen/gates/character.test.ts`: every token a character moves at today's value with no character,
  and the sheets reading them (a panel, its head, title, tag and body, the aurora, a table's, a list's
  rows); each axis value setting tokens only, each in its bounds, no colour in `character.css`, and every
  preset a set of axis values. `gates/tint.test.ts`: every warmth on every material in Lumen, Pearl and
  Dune, at every fifth hue, keeps body ink at 4.5:1 or more and the accent at 3:1 or more, fill and
  texture laid over both backgrounds, and over each of the aurora's lights at its strongest (Pearl's on a
  project's page soft glows of its hue). `shell/palette.test.tsx`: Celebration's Pearl worn on its page
  only, every other project and place wearing the person's; the Look chip's palette, and the page's
  usual one given back. `use/lines.test.tsx`: the ledger (its sum worked out, a written
  total kept, the rows shown summed when more were left out, figures with units aligned, no sum without
  numbers), cards sorted, steps counted as ticked, groups in order with Other last, a route's ends, a
  schedule's times and its day, milestones from today; `LINES_MAX` lines and the empty state in each.
  `shell/look.test.tsx`: the chip's presets, axes, hue (kept once, when let go), Athena's choice sending
  none, her why, and a change not kept taken back. `shell/shell.test.tsx`: the frame wearing a project's
  character and its hue, and none on another project or the setup.
- `lumen/shell/shell.test.tsx`: a project opening with its report's parts as panels, the list of projects and the
  stepper; reserved outlines, a refusal with its retry, an empty report arranged on request; a project
  with no records; L1 and L2 and Escape back; the sheet's card, its checks and Simulated, signing only on
  the hold; a question streamed into the bubble with the project's id, another turn's words refused; an
  unreachable turn's reason; the three reply placements kept on this computer; the Look chip only on the
  setup; B, U, D and `/`; Tab starting at the bar again after the focused thing went with its stage, and a focus
  on the bar kept; every project in one list by name, with what waits in it; `#lumen` and a project that is gone; the Pages menu with every place in it
  and the stepper's Its page; `lang` and `dir`. The places have their own tests ([the places](lumen-places.md)).
- `lumen/shell/shell.test.tsx` (the sheet): a record's body as its own fields, every key and every value
  of it (a long sentence, a figure, false, null, an empty string, a list, a nested object) on the sheet
  whole and in the body's order, no JSON of it.
- `lumen/shell/attention.test.ts`: the caption after the lens and below it where it fits, turned at the
  window's end edge in either reading direction, above the lens near the foot.
- `lumen/shell/panel.test.tsx`: the second names of all panels measured in one go, a cut one stepping aside and kept
  as its head's tooltip; a panel's body keeps its own state from empty to ready to partial and back,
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
- `lumen/gates/worn.test.ts`: the person's colour and her form each set the properties of their layer and no others; the
  accent at every one of 360 hues in the three palettes, on the ground and under words; ink over the light of each of
  her fourteen forms.
- `lumen/avatar/avatar.test.tsx`, `door.test.tsx`: the three questions and their addresses, what is sent, a form that
  cannot be had, a refusal, a colour tried and let go, everything given back, and she herself to the window; the page without her; the way to it from the bar. What
  comes after what: her words once she stands there, the last light that was touched, its card at once,
  the light a hand rests on, the question without her. `lumen/stages.test.tsx`: the page is there when its code was brought.
- `lumen/avatar/tried.test.tsx`, `motion/shell.test.tsx`: a colour that is tried on draws nothing again, and another light or
  form leaves the page as it is. `motion/light.test.ts`: one fade for the window. `meeting/seats/unpack.test.ts`, `reel.test.ts`: three films at
  a time, each decoded once for two rows, and no more kept than one light's. `her/written.test.ts`: her words are measured
  while they move, and not at rest. `settings/reads.test.ts`: a read that brings no news tells nobody.
- `lumen/shell/window.test.tsx`: no controls where the system draws a frame, what each does, what the strip moves.
- `lumen/gates/sheets.test.ts` and `lumen/gates/literals.test.ts`: every sheet's tokens, floor, colours,
  layers, scope, reduced motion and logical properties, and no class drawn by two parts of the app; no English typed into Lumen's JSX.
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

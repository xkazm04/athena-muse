# Composing a need's page

What the UI night taught about composing a page freely and still having it look designed. Each rule is
"when X, do Y, because Z", with the case and the shot that taught it and where it lives: the **renderer**
(how a kind of part draws itself), the **layout** (where each part stands), the **panel** (the decision
panel), a **token**, or a **prompt** (what the model is asked). The judge is the night's lens: a page
passes with no disqualifier, no criterion at zero and level 3 or above; correctness is the floor, not a
pass. Shots are named as the night's shot folder names them; they are not kept in the tree.

The split that holds every rule below: **the model chooses, the layout places.** The model says which
parts a page holds, what each holds and how much it matters. It never says a size or a place. The window
works the size and place out from what each part holds, and every part draws its own figures in the one
style. Rules of the first kind live in the prompt; the rest live in code, so the next page cannot repeat
the mistake whatever the model writes.

## The decision panel

- **When a page asks more than one question, show one at a time and send the picks together**, because a
  scroll of five questions covered the page and each pick sent a turn of its own (the owner: "overcrowded,
  cannot batch questions"). Numbered steps at the foot move between them and mark the picked; a pick
  brings the next unpicked question forward; "Send 2 answers" sends one turn. Wedding,
  `b1-wedding-1-before` → `b1-wedding-1-after`. Panel (`needs/Decision.tsx`).
- **When a part is drawn, dock the panel at the stage's end; while every part still waits for the
  answers, centre it**, because a centred overlay over drawn parts hides the page it is deciding, and a
  page of outlines has nothing to hide (the owner asked for a "center Q&A" before the scope is known).
  Wedding, flat. Panel and layout (`NeedStage.tsx` place, `needs.css` dock).
- **When the answer is a plain ask (no part, no question), let her words be the page, set large when
  they are one line**, because a "Decisions" panel around "17 × 23 = 391." is a widget around a one-line
  answer. Plain asks, `b1-plain-sum-before` → `b1-plain-sum-after`. Panel (`place="answer"`).
- **When a question stands in front, show her first whole sentences above it, and the rest on "Read
  all"**, because four clamped lines ended mid-phrase ("…ask venues whether Sunday rates are lower an…").
  Wedding and flat, `r1-wed-open` → `b1x-wed-open`. Panel (`page.ts leadOf`).
- **When the panel's options run past its foot, fade its edge**, so the last option reads as more to
  scroll to, not as cut text. Wedding, `r4-wed-open`. Panel (`needs.css .lm-dc__body`).
- **When the panel stands centred over parts that wait for the answers, let the questions stand alone**,
  because half covered, the outlines' heads read as cut. Made small, the outlines show what will be drawn.
  Wedding, first turn, `r3-wedq-open` → `r4-wedq-open`. Layout (`needs.css`).
- **When the closing question is a step, name it ("Keep"), not a sixth number**, because six dots beside
  "5 questions open" disagreed. Wedding. Panel (`Decision.tsx`).
- **When her words are the page's, the dock's corner keeps no copy of them**, because they stood twice.
  Every case. Shell (`LumenShell.tsx`, one hunk).
- **When words about a question are optional, put them a link away ("In my own words")**, because an
  input under every question is one more box in a crowded panel. Panel.
- **When the panel is centred, let three options stand in one row, each tag under its option's words**,
  because two columns sent the third option under the foot, and a tag beside the words left the label
  three words wide. Wedding, `b1-wedding-1-after`. Panel CSS (`needs.css`, a container query).
- **When a question is answered, show what was asked over what was picked, both whole**, because side by
  side the question was cut to "Where will the weddin…". Wedding, `b1-wedding-old-after`. Panel CSS.

## The layout

- **When the model outlines parts, ask it for a weight (primary, supporting, aside; one primary) and
  never for a span**, because given spans it filled the page with what it had, not with what reads: the
  flat's strip of five dots took two thirds of the page and its nine-row table showed two. Flat,
  `b1-flat-2-before` → `b1-flat-2-after-small`. Prompt (`OUTLINE_FRAME` weight) and layout
  (`needs/slots.ts pagePlan`).
- **When an overview is drawn, give it the rows its drawing needs, not the rows left**: a dashboard one, a
  collage of seven tiles or more two, a route without bookings one, because a graphic gets taller without
  saying more. Flat, trip. Layout (`overviewRows`).
- **When three parts, or a second long list, stand under an overview, lay the overview across one row and
  give each part two**, because a list one row tall showed nothing but "11 more". The overview is drawn
  from the parts, so the parts' lines come first. Wedding and trip, `b1-wedding-2-before-small` →
  `b1-wedding-2-after-small`. Layout.
- **When a list is long and others stand beside it, give it a column the page's height**, because a list
  reads down; a wide short band cuts it to two lines. Wedding checklist. Layout.
- **When a page could hold a fourth part, say so in the prompt: most pages need one or two, and a
  checklist whose lines carry their costs is the budget already**, because the wedding drew the same money
  twice, as a checklist and as a table. Prompt (`OUTLINE_FRAME`).
- **When a part is one row tall, set its figure and words beside its graphic**, because stacked they leave
  the graphic a strip too low to read. Wedding, trip. Renderer (`overview.css`, a style query on the
  panel's rows).

## Figures and surfaces

- **When figures sit in tiles, draw the tiles flat on the panel's ground, one tint per group, with no
  border and no pill round a price**, because a priced pill in a bordered tile in a panel is three
  surfaces deep (the owner: "Card inside cards just don't work well"). Wedding, `b1-wedding-2-before-open`
  → `b1-wedding-2-after-open`. Renderer (`use/treemap.css`, `overview.css`).
- **When a collage shows money, draw it as a treemap whose area is each line's share, and let a tile's
  words step aside whole (its group, then its words, then its price), never cut**, because a grid of tiles
  sized by a weight left a large tile empty and cut "€16,15". Measure again once the faces load: a
  fallback face measures narrower. Wedding. Renderer (`use/treemap.tsx`).
- **When a table's head names its currency or "%", set its numbers so, its sum too, and stand a column
  of figures at the end under its head**, because "5,850" beside "€16,150" reads as two kinds of number.
  Ask the part for heads that name their unit ("Cost (EUR)"). Wedding, flat. Renderer
  (`use/format.ts unitOfHead`, `use/lines.tsx`) and prompt (`part_prompts.py`).
- **When the page's parts are built in separate calls, tell each one the page's money is in one
  currency**, because the trip drew "€8,110" beside "$13,000". Trip, `b1-trip-2-before` →
  `b1-trip-2-after-small`. Prompt (`BUILD_FRAME`).
- **When a figure is an estimate, say it to three significant figures in the page's one money style
  (CZK 11,100,000) and keep the exact one as its tooltip**, because "CZK 11,111,391" from four asking
  prices claims a precision it does not have, and "CZK 11.1M" beside a table's "CZK 180,000" is one
  quantity in two styles. Flat, `b1-flat-2-after-small` → `b1z-flat-small`. Renderer (`format.ts rough`).
- **When the page computes a quantity, her words name its figure by what it is and give no number for
  it**, because her "8.5 to 10.5 million" stood beside the dashboard's estimate, and told the page's
  figure, she cited the last turn's ("EUR 66.70" beside the redrawn €67.40): she talks while the parts
  are drawn again. Flat, `b1z-flat-open`; dinners, `b2-dinner-1-open` → `b2-dinner-2-open`. Prompt
  (`TALK_WORTH`, `TALK_FIGURE`).
- **When the overview has a sentence, it never says the total**, because "about €67" stood beside the
  €67.40 the daemon summed. Dinners, `b2-dinner-1-open`. Prompt (`DRAW_FRAME`).
- **When a table counts money, it writes whole amounts, and a head that counts in millions gives its
  numbers no currency**, because "Price (million CZK)" set 9.2 as "CZK 9.20" beside CZK 10,700,000.
  Flat, `b1y-flat-small` → `b1z-flat-small`. Prompt (`part_prompts.py`) and renderer (`currencyOfHead`,
  `overview._currency_in`).
- **When a dashboard has fewer than six listings, say them in a sentence; one listing is one, not a
  range**, because three dots across 700 px is a widget around one line, and "CZK 198,148 to CZK 198,148"
  says nothing. Flat and sale. Renderer (`STRIP_MIN`, `overview.dash.single`).
- **When the median is the dashboard's figure, its sentence does not say it again.** Sale,
  `r1-sell-L1-0`. Renderer.
- **When a chart stands beside a figure, label it: its ends, its median, the person's own mark; and let
  the sentence under it say only what the chart cannot (its sources)**, because five unlabelled dots are
  decoration, and a line repeating the chart's numbers is the page saying everything twice. When nothing
  is known of the person's own, the median read is the figure. Flat and sale, `b1-sell-1-after`.
  Renderer (`overview.tsx Range`).
- **When a table stands in a narrow column, give it the columns that hold figures and fold the words
  that describe a row (its place, its site) under the row's name**, because six columns in the L1 aside
  cut "Site" at the edge. Flat, `b1-flat-after-L1-0`. Renderer (`overview.tsx`).
- **When a line has a layer to open, make the door a quiet link under its cost, not a pill beside it**,
  because the pill squeezed a checklist's words to four lines in a column. Wedding checklist. Renderer
  (`use/lines.css`).
- **When a milestone stands in a narrow panel, set its date and how far off it is on one line and its
  words under them at the panel's width**, because three columns wrapped each step to four lines and none
  fitted. Wedding timeline. Renderer (`use/lines.css`, a container query).

- **When the overview draws a part's lines, that part stands aside at L0 and opens from the overview**,
  because the collage drew the budget table's nine lines over the table, and the hero route the route's
  fourteen stops over the route: each copy had half the room and both were cut. Wedding and trip,
  `b1-wedding-2-after-small` → `r1-wed-small`, `b1-trip-1-after` → `b1x-trip-small`. Layout
  (`NeedStage.tsx drawnBy`) and prompt (`OUTLINE_FRAME`: no line shown twice).
- **When collage tiles are too small for their words and price, fold the smallest into one tile that says
  how many lines it holds and what they cost**, because tiles showed "EUR 500" with no words, or nothing.
  Wedding, `r1-wed-small` ("3 smaller lines €2,300"). Renderer (`treemap.tsx folded`).
- **When a route stands closed, show the stops that fit its room whole, then "N more stops"**, because
  stop names were clamped at three lines. Trip, `b1x-trip-small`. Renderer (`RouteMap`, measured).
- **When a part is opened (L1), it takes the stage's width and its source stands under it as one line; a
  list still steps aside whole with its count**, because the side pane copied the part at 425 px and cut
  it with no count, Reserve with it. Every case, `b1-wedding-after-L1-0` → `r1-wed-L1-0`. Layout
  (`needs.css`; a :has() cannot hold a :has(), so the pane is read by its children).
- **When a list is opened, keep it at a reading width**, because a step's words and "in 22 days" stood
  1,100 px apart. Wedding, `r4-wed-L1-1`. Layout (`needs.css`).
- **When an overview is a dashboard, its row is as tall as its band**, because at 1920 its third of the
  page held 60 px of figures. Flat, `b1x-flat-1920` → `b1y-flat-1920`. Layout (`needs.css`).
- **When a head counts ticks, the list does not count them again**, because "0 of 11 ticked" stood over
  a "0 of 11" bar. Sale. Layout (`needs.css`).
- **When the lines aside are counted in a total's row, the count stands first and the word beside the
  sum**, because "Total 6 more" read as one phrase. Sale and trip. Renderer (`lines.tsx CostTotal`).

- **When a board draws lines, each is a row on the panel's ground with a hairline, and closed, the
  longest group gives way until the lines fit, then "N more lines"**, because a card per line inside the
  overview's card was cut at the panel's foot. Dinners, `b2-dinner-open` → `b2a-dinner-open`. Renderer
  (`overview.tsx Board`). Lines hung on a route's stops are rows the same way.
- **When a board has no line priced and no groups, it stands aside and its part stands**, because the
  café's page was three item names the page's height while its table, with every column, stood aside.
  Café, `b2-cafe-small` → `b2a-cafe-small`. Layout (`NeedStage.tsx thin`).
- **When a page stands one part, or two side by side, each is as tall as what it holds**, because three
  rows of stock stood in a panel the page's height, nine tenths of it empty. A graphic that fills its
  panel keeps its place. Café and appointments, `b2a-cafe-small` → `b2b-cafe-small`. Layout (`needs.css`).
- **When a table stands on a wide page, it keeps a reading width**, because "Coffee (kg)" stood 600 px
  from its 8 at 1920. Café, `b2a-cafe-1920`. Layout (`needs.css`).
- **When a table's column would hold the same words in every row, the model leaves it out**, because
  "Not booked yet" and "Add your off-shift times" filled every row. Appointments, `b2-appt-open` →
  `b2a-appt-open`. Prompt (`part_prompts.py`).
- **When she wrote something (a draft), it is the page**: with nothing drawn, words that run past their
  lead; beside parts, words past her note from 600 characters on (`WRITTEN`). Her first paragraph, which
  says what she wrote, stays with the questions. Because the job ad stood behind "Read all", first in the
  centred questions with an empty page behind, then in the docked panel beside its checklist. Job ad,
  `b2-job-small` → `b2b-job-small`, `b2-job-1-open` → `b2e-job-open`. Layout (`NeedStage.tsx`).
- **When a collage is opened, it keeps the panel's height**, because opened as a list is, it fell to one
  strip of tiles over an empty panel. Wedding, `fin-wed-L1-0` → `fin2-wed-L1-0`. Renderer
  (`overview.css`).
- **When an opened part scrolls, it fades at its edge**, because the trip's opened map stopped its
  loose bookings mid-line at a hard edge. Trip, `b2r-trip-L1-0` → `b2s-trip-L1-0`. Layout (`needs.css`).
- **When a step is dated today, it is still to come**, because tonight's dinner stood above "Today",
  faded as past (a date-only step is kept at midnight UTC). Dinners. Renderer (`lines.tsx`, one hunk).

## Type

- **When words come from the model (titles, heads, totals), never set them in capitals**, because they
  run long, and capitals in a mono face take the width and shout. Every page of the batch. Token
  (`--lm-pt-case` on a need's page) and renderer (`use/lines.css` heads and totals).
- **When a part is opened, its trail of titles follows the titles' case**, because the trail repeats the
  model's titles, and "BOOK FAMILY ROOMS FOR 14 NIGHTS NOW, AS BLOSSOM SEASON FILLS EARLY" is a shout.
  Trip, `b1-trip-after-L2`. Token-level CSS on a need's page (`needs.css`).
- **When a panel's title and its tag share a head, neither is cut: the tag, the count and the button keep
  their width, the title wraps in what is left, and a narrow head lets its count go**, because "Wh…" and
  then "Assu…" named nothing. Wedding and flat. Layout (`needs.css`).
- **When a need's title is long, it wraps, and the head grows**, because the person's own sentence was cut
  mid-word ("4th fl…", "Help us …"). Every case. Layout (`needs.css`).
- **When muted words stand on any surface of any look, they read 4.5:1**, because Celebration's rose and
  Ledger's part surface held them at 3.6 to 4.4:1. Every case. Token (`palettes.css`, guarded by
  `gates/tint.test.ts`).
- **When dates appear on one page, they share one style ("Apr 1")**, because the route set "APR 1" in
  capitals beside "Apr 1". Trip. Renderer (`lines.css`, `RouteMap` uses the timeline's `whenOf`).

## Layout constants

Design rules, not a person's settings: each changes only how what is there is laid out, never what is
spent or decided, so none is in the settings catalogue. Their one home is the window's
`lumen/theme/layout.ts`, with a line each on why; the widths reach the sheets as custom properties set on
the frame (`--lm-read-*`), and `theme/layout.test.ts` holds every sheet to them.

| Constant | Value | Why (the case that taught it) |
| --- | --- | --- |
| `STRIP_MIN` | 6 listings | fewer are a sentence, not a range: three dots across 700 px (flat, sale) |
| `LEAD` | 220 letters | her whole first sentences above a question; four clamped lines ended mid-phrase (wedding) |
| `WRITTEN` | 600 letters | beside parts, her words past her note are a part of the page (job ad redrawn) |
| `READING.list` | 64em | an opened list: a step and "in 22 days" stood 1,100 px apart (wedding) |
| `READING.table` | 72em | a table: "Coffee (kg)" stood 600 px from its 8 (café at 1920) |
| `READING.board` | 80em | an opened board: a line and its price one glance apart (dinners) |
| `READING.prose` | 68ch | her writing and her plain answer: a line of prose (job ad, plain asks) |
| `READING.range` | 40em | a range of listings: a scale of a handful, not a rule across the stage (flat) |

Two stay in the sheets because CSS cannot read a custom property there: a part's head lets its count go
under 340 px (a container query, the flat), and a scrolling edge fades over 28 px (a gradient stop).
`PARTS_SHOWN` (3) and `PAGE_ROWS` (3) are the page plan's own, in `needs/slots.ts`.

## What is still open

- At 1366 × 768 the docked panel holds her words, an answered question and one or two options; the rest
  scroll past a faded edge. A shorter option (its description on one line) would hold three.
- Outlines that wait for the answers fill the page with two full-height dashed boxes once the panel is
  made small (`b1x-wedq-small`). One quiet line per waiting part would say as much.
- A table's column of one placeholder is a prompt rule only: the renderer could fold such a column into
  one line under the table ("Booked slot: not yet, for all three"), but `use/lines.tsx` is another
  session's file.
- A layer left mid-compose is now composed on its own thread; whether the window should show that it is
  still being composed when it comes back is not settled.

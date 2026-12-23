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
- **When a question stands in front, hold her words above it to four lines with "Read all"**, because her
  preamble pushed the options under the panel's foot. Wedding. Panel.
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
- **When a figure is an estimate, say it to its precision (three figures, compact) and keep the exact one
  as its tooltip**, because "CZK 11,111,391" from four asking prices claims a precision it does not have.
  Flat. Renderer (`format.ts rough`).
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

## Type

- **When words come from the model (titles, heads, totals), never set them in capitals**, because they
  run long, and capitals in a mono face take the width and shout. Every page of the batch. Token
  (`--lm-pt-case` on a need's page) and renderer (`use/lines.css` heads and totals).
- **When a part is opened, its trail of titles follows the titles' case**, because the trail repeats the
  model's titles, and "BOOK FAMILY ROOMS FOR 14 NIGHTS NOW, AS BLOSSOM SEASON FILLS EARLY" is a shout.
  Trip, `b1-trip-after-L2`. Token-level CSS on a need's page (`needs.css`).
- **When a panel's title and its tag share a head, the title keeps its width first**, because "Wh…"
  beside "Drawn after your answers" named nothing. Wedding, first turn. Token-level CSS (`needs.css`).

## What is still open

- A need's page shows her words twice: in the panel and again in the dock's corner, because the shell
  sends a need page's floating reply to the corner (`shell/LumenShell.tsx`). A shell rule, reported, not
  changed here.
- At L1 a table part shows its table twice: in the body and again, narrower, in the aside
  (`b1-flat-after-L1-1`). The aside should hold what the body cannot: its explanation and its source.
  `use/lines.tsx`, another session's file, so not changed tonight.
- At L1 a dashboard's body stands its figure and range at the top and leaves the rest empty, while its
  listings scroll in the narrow aside (`b1-flat-after-L1-0`): the listings belong under the range.
- On a tall window the page's rows are equal thirds, so a one-row dashboard holds half its row empty and
  an eight-row table a third of its two (`b1-flat-2-after-1920`): a row should be sized by what it holds.
- A treemap of many small costs still has slivers that carry no words (`b1-wedding-old-after`).
- The overview repeats its parts' lines (a collage of the budget table beside the table; a route map
  beside the route). Whether the overview should be drawn when one part already holds the same lines is a
  prompt and product question, not settled here.

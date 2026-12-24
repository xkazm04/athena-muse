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
  they are one line, and a one-sentence answer drops its full stop**, because a "Decisions" panel around
  "17 × 23 = 391." is a widget around a one-line answer, and a display figure ends without one (the
  critic, `fin-sum-open`). Plain asks, `b1-plain-sum-before` → `b1-plain-sum-after`. Panel
  (`place="answer"`, `page.ts displayed`).
- **When a question stands in front, show her first whole sentences above it, and the rest on "Read
  all"**, because four clamped lines ended mid-phrase ("…ask venues whether Sunday rates are lower an…").
  Wedding and flat, `r1-wed-open` → `b1x-wed-open`. Panel (`page.ts leadOf`).
- **When the panel's options run past its foot, end the body on the last whole option and fade the edge
  under it; when all it holds fits, no edge fades**, so no option stands half under the pager or the fade; the rest is a scroll away. The fade
  alone left the next option sliced (the critic, `fin2-wed-open`, D1). Wedding, `r4-wed-open`. Panel
  (`Decision.tsx useWholeEnd`, `needs.css .lm-dc__body`).
- **When a question is open, it is the panel's largest words, her note a step below**, because her note
  and the question stood in one size and the eye did not know which to answer (the critic,
  `fin-wedq-open`). Panel CSS (`.lm-dc-q__ask`).
- **When a need's page has tools (its look, its questions, keep, forget), they stand on the eyebrow row**,
  because "5 questions open" beside the title squeezed the person's own words at 1366 (the critic,
  `fin-appt-small`). Layout (`needs.css`, the head's grid).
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
- **When a question opens whose options run past the panel's foot, her words above it stand as their
  first sentence, whole, with "Read all" under it, and the panel opens at its top, never scrolled**,
  so its options get the panel's height first: the docked panel at 1366 had shown a question's first
  option only (`k-wed-open`). Scrolled to the question instead, her words stood sliced under the header's
  rule, and where too little stood under the question it could not even reach the top (the z- pass:
  `z-dinner-first`, `z-surv-first`, `z-job-first`, D1); clamped to two lines instead, they ended in "…"
  (`zz-*-open`, D1). Panel (`Decision.tsx` `brief`, `decision.test.tsx`).
- **When the panel scrolls, it comes to rest with a whole part at its top (a question's heading, an
  answered line, an option) under a rule**: every whole part is a snap point at its start, and its end
  is reckoned from the parts whole under its top when it is fitted. Because snapped by their ends, the
  panels of the appointments, the dinners, the Spanish plan and the wedding sliced a heading at their top
  under a fade (the critic b4, cause 3). Its end is not reckoned again each time a scroll rests, and a
  resize its own cap causes is not heard: either fed the snap, and the trip's panel moved every second
  with no option to pick (the final pass). Panel (`needs.css` `scroll-snap-align: start`,
  `needs/wholeEnd.ts`).
- **When a question is answered, it folds into what was asked and, under it, what was picked, each
  wrapping whole**, because in one line, cut short, the answer ran off the panel's edge ("Where will the
  wedding be? Name the country and town or re…"; the critic on the z- pass, `z-cafe-open`, `z-mort-open`,
  `z-sell-open`, `z-surv-open`, `z-wed-open`, D1). Panel CSS (`.lm-dc-q__fold`).
  - The night's check (`check.py`, not committed) called that ellipsis "sliced" on every `-open` shot. It
    was a false call on the check's part, and it is left as it is in the check; the line no longer has an
    ellipsis.

## The layout

### The rule

One rule in one module lays out a need's page: `needs/compose.ts`, a pure function with its unit tests in
`compose.test.ts`. NeedStage measures the parts (`useCompose`, `measureCard`) and draws what the rule
answers. It replaced the patches that sized parts by their grid slot. That was the critic's top cause in
b2 and again in b4 ("parts sized by their grid slot, not their content"): the café's 1864 px card around
630 px of text, two 460 px cards beside the docked panel, a table of four columns with 850 px empty
beside it.

- **Each part reports its intrinsic size.** Drawn apart from the grid with every line standing, it
  reports:
  - the width its content needs (a table's natural columns, a prose measure of about 65 characters, a
    list's longest line at that measure);
  - its height at each span of `SPANS`, at the width it will be drawn there;
  - its floor: its head and first line, with a table's head and a list's total, and "N more";
  - its least: its head and "N more".

  Lines laid across the page (a timeline across) stand or step aside together, so their floor is all of
  them.
- **The layout gives each part the smallest span that holds its width, or a narrower one down to 40% of
  its width (`NARROWEST`, never under `PART_MIN` or its narrowest content), and a part goes into the
  first row with room for it.** Of the layouts these allow, the page takes the one that weighs least: the
  px of lines it hides (the answer's double), a tenth of the px a part is drawn narrower than its width,
  and a whole page when a part says "N more" beside ground wider than a quarter of the stage
  (`stranded`). Parts whose widths fit side by side share a row, and the page draws them in the order
  the rule places them. Because packed in reading order only, narrow parts stacked in one column and
  were then cut by height: the flat's table at 2 rows and "7 more" beside an empty half, the literature
  review's sources at 1 row and "6 more" with a third empty (the director, the z- pass). Reading order
  still decides who comes first:
  1. her written answer;
  2. the overview, when it is the answer (a figure, or the graphic of the part that answers);
  3. the part that answers;
  4. the overview, when it is not;
  5. the parts by weight, her order among equals.

  Because the literature review's synthesis was the smallest card, under a board of citations, and the
  dinners' shopping board stood over the seven dinners.
- **A row's leftover goes to the part that hides rows there, when widening saves it a line or more**
  (`MIN_GAIN`). A graphic that reflows into any width (a collage, a map, a board) takes it first. A part
  that hides rows is drawn as wide as its span where that shortens it.
- **Every row reaches the stage's edge, except prose**: what is left goes to the row's last card that
  does not read at a measure, and each such card is as wide as its span; a table drawn wider spreads its
  columns, a list its lines. Because cards at their content's width left holes beside the panel,
  staircases of 734, 675 and 496 px, and at 1920 the 1366 layout in a corner (the critic, the z- pass,
  cause 1). Prose keeps its measure and its card (the café's 1864 px card around 630 px of text): a row
  of prose alone leaves the rest the page's ground (`--lm-fit-rest`). Beside the docked panel prose
  reaches its row's end too, since the ground there is a hole before the panel (the flat's words at
  634 px, 300 px empty before it, `zz-flat-open`). The px a card at its measure leaves go to the row's
  last card that reaches its end (the flat's table had stopped 20 px short).
- **Beside the docked panel, the same rule holds in the width left**: its layouts weighed as the page's,
  so a table hiding rows under her words goes beside them when that shows it whole (the flat's opened
  page: "7 more" under 300 px of empty ground, then all 9 rows beside her words, `zz-flat-open`). A
  first part alone across the width, the others under it, had been fixed.
- **The page's height is shared by need.** When every row fits, each gets its full height. Otherwise each
  gets its floor, and what is left goes in reading order to the rows that hold lines, then to a row of
  graphics, so the answer keeps its lines and a list across the page is not left with its head alone
  under a collage (the wedding's road, "11 more" under its collage). A graphic's hidden lines weigh as
  any part's: a board given less shows fewer of them (the dinners' board, 2 of 24 under the dinners).
  - A graphic's floor is its head and a band of it, and a map's band holds its first stop whole, its date
    with it: the trip's first stop stood cut through "Apr 1" (`zm-trip-open`, D1; `NeedStage.tsx`
    `measureCard`).
  - An overview given `BAND_MAX` or more sets its head above its graphic, its intro sentence with it, the
    graphic across the card; under that it is a band, its head beside the graphic. Beside, a hero figure
    owned a full-height empty column (the trip's ¥1,515,400 over 350 px of nothing, the wedding's €18,000
    over 150 px, the last critic), and a board given the page's height ran its groups in two columns
    (`zm-dinner-small`, 7 of 24 lines aside where `m-dinner-small` stood whole). Above a band, it drew
    "23 more lines" over its foot (`zm-dinner-open`). It is measured as it is drawn: above for its
    heights, beside for its floor (`measureCard`, `Sized.overview`). Above, the head wraps: its caption
    and sentence go under the figure in a narrow card, never squeezed beside it into a sliver cut at the
    card's edge (`zz2-dinner-open`, "€10.50 under the €90.00 you"; `use/overview.css`). What its figures
    rest on is one paragraph under it: a note a line, the dinners' board lost three lines to a second
    note (`zm2-dinner-small`).
  - Her words that fit their card keep no room for a fade under them (`zz2-cafe-small`, 28 px of nothing
    under three lines once the wrong figures went; `needs/needs.css`).
  - **A timeline beside another part stands upright**, its steps one under another, and stands beside its
    neighbour: alone in its row, the ground its steps leave weighs as empty (compose `weigh`). Laid
    across in a grid of narrow columns under the board, the mortgage's dated steps lost the deadline's
    place, where `m-mort-small` had them upright beside it (`zm-mort-small`, `zm-span-1920`, the wedding's
    road). Across only when it is the page's only part (`Sized.upright`; `use/lines.css` reads the rows).
  - A collage folds its smallest lines into one tile only past `FOLD_FROM` lines, and never into more than
    the smallest line named beside it: "5 smaller lines €5,300" had stood the wedding's second tile, its
    nine lines folded to four (`use/treemap.tsx` `folded`).
  - A graphic's floor keeps its head's column whole with the line that says what was assumed under it:
    in a band, the dinners' caption ran under "Figures assumed by Athena" (`zm-dinner-open`).
  - A board fits its lines without the line that says how many more, which stands only while lines step
    aside: with it standing, a board given its whole height kept two lines aside for its room, and stayed
    so (`zm-dinner-small`; `use/overview.tsx` `Board`, one hunk, with its card's growing heard).
  - An overview one row tall whose head has nothing to show closed (a board of unpriced lines) gives its
    figure column to the graphic: its 17em stood empty beside the literature's sources and the Spanish
    plan's situations (`zm-lit-small`, `zm-span-small`; `use/overview.css`, one hunk).
  - On a dashboard's range, her flat's name stands to its mark's end near the start, as it stands to its
    start near the end: centred on a mark at 10% of the narrowed sale's panel, "Your flat" ran off it
    (`zz-sell-open`, D1; `use/overview.tsx` `Range`).
  - When the floors alone overflow, the last parts give way first, each to its least, whole. A card given
    a height between its least and its floor shows no more than its least: the Spanish plan's timeline
    across the page, 3 px short of its floor, stepped every step aside.
  - Each card is given a definite height: as tall as it is, up to its row's share. A card sized by what
    it showed never grew when its place did, and kept its lines aside: the appointments' checklist was
    given 410 px and drew 234.
- **Opened (L1), the frame is the row:**
  - a table takes its natural width, up to the frame (opened tables had stopped at 960 of 1318 px);
  - her writing stands in one column at its reading measure and ends on a whole paragraph (the opened
    draft had run in two newspaper columns);
  - a list in groups stands as its groups whole, in a grid of reading-width columns, row by row, the frame
    scrolling past them: in balanced columns taller than the frame, lines stood under a column's foot
    with no cue (the dinners' opened board, 5 of 7 vegetables, `z-dinner-L1-1`, D1);
  - a long list of steps runs in two columns;
  - while rows stand below its end, a line at its foot says so ("More below"), its room kept under the
    last whole row (`wholeEnd` `cue`): the wedding's eleventh step stood under the footer with no cue;
  - a line's door and its cost stand on one row, the cost last, so the rows keep one height ("Options ›"
    had wrapped under the cost, rows of three heights; `use/lines.css`).
- **A part whose L0 shows all of it is not offered open.** This holds for her writing too, once all of it
  stands: the café's five lines had opened onto the same five lines.

The rule removed these patches:

- `useRoomy` and `useRoomyMeasure`: a column took half the page when it hid lines beside a short side,
  and the rows under an overview were measured first (`data-under`).
- `slots.ts` `pagePlan`, `dockPlan` and `stackPlan`, with `overviewRows`, `PAGE_ROWS` and `PagePart`:
  spans and rows by kind, two columns beside the docked panel, and her answer stacked over a lone part
  (`data-lead`).
- The `fit-content(var(--lm-size-row))` rows and `SIZES.row`.
- `SIZES.under` and `SLACK`.
- The rule that stretched a card hiding lines to its place's height.
- The `inline-size: fit-content` rules for a table across the page and for a dashboard.
- The cap of an opened table at `READING.table`.
- Her writing in two columns from 72em.

`linesOf` and the kept page's `keptParts`, `keptOrder` and `keptRows` stay in `slots.ts`; the use track
reads them.

### What the rule rests on

- **When the model outlines parts, ask it for a weight (primary, supporting, aside; one primary) and
  never for a span**, because given spans it filled the page with what it had, not with what reads: the
  flat's strip of five dots took two thirds of the page and its nine-row table showed two. When the answer
  is words (what is known, a draft, a rule), no slot is primary: her words lead. Flat,
  `b1-flat-2-before` → `b1-flat-2-after-small`; literature review (the critic b4). Prompt
  (`OUTLINE_FRAME` weight) and layout (the rule's reading order).
- **When a page could hold a fourth part, say so in the prompt: most pages need one or two, and a
  checklist whose lines carry their costs is the budget already**, because the wedding drew the same money
  twice, as a checklist and as a table. Prompt (`OUTLINE_FRAME`).
- **When a part is one row tall, set its figure and words beside its graphic**, because stacked they leave
  the graphic a strip too low to read. Wedding, trip. Renderer (`overview.css`, a style query on the
  panel's rows).

## Figures and surfaces

- **Every figure is the data's, never the model's words** (registry: model-composed-workspace):
  - an overview's total is always its kept lines added up, and a total written otherwise is said under it
    ("it had been written as €66.70"): the dinners' board said €66.70 over lines of €63.70 (`use/totals.ts`
    `withoutTotals` `said`);
  - a map counts its stops ("Map of 14 stops"): "Map of 10 lines" stood over 14 stops (`use/overview.tsx`);
  - her words give no row of a table on the page another figure than the table holds: such a sentence
    goes, and one says the figures are the table's (the café's "reorder coffee at about 2 kg", its table
    1.5; `needs/agree.ts` `agreeing`). Where her words stand is read from them as written;
  - with no estimate on the page, a table's column that names the estimate goes: "CZK 8,900,000 in the
    estimate" stood beside "too few listings to estimate" (`needs/agree.ts` `withoutEstimate`).
  - Not the renderer's to mend: a count in her words or the need's (the mortgage's "14 documents" over a
    list of 15 lines; the trip's "14 nights" over 13) stays as written.
- **Every day goes through the one formatter**: a schedule's day that names no time is written "Dec 24",
  never "2026-12-24" (`zz-dinner`; `use/lines.tsx` `timeOf`).

- **When a line of a part is its lines' own total (labelled so, or the sum of all the others), it is not
  one of them**: no tile, not in the total, and the overview says it left it out. Because the wedding's
  budget row "Total €18,000" was drawn as the collage's largest tile and summed again: "€36,000, total of
  13 priced lines" (the director, `z-wed-open`). Prompt (`part_prompts.py`: no row or line of the total),
  daemon (`needs/overview.py` `_without_totals`) and renderer (`use/totals.ts` `withoutTotals`), so a page
  drawn before stays right.
- **When her words set a cap ("under €90"), the overview's total says how far under or over it is**,
  because the dinners' €79.50 was never set against her €90 (the critic, `z-dinner-open`). Renderer
  (`use/totals.ts` `capIn`, the need's words in the part's scope).
- **When a flat's worth is drawn, only listings in its district are comparables, and fewer than three
  make no estimate**: the dashboard says "Too few listings in your district to estimate", and how many
  were read elsewhere and left out. Because the flat in Prague 7 was valued on one listing, and that one
  in Praha 8 (the director, `z-flat-*`). A district's number must match (Prague 7 is Praha 7); with none,
  a word of its name. Daemon (`needs/overview.py` `in_district`, `COMPARABLES_MIN`), prompt (`DRAW_FRAME`
  `district`), renderer (`use/overview.tsx`).
- **When a column's head names a year, an id or a code, its numbers are written as they are and never
  summed**, because the sources table printed "2,019" beside "Qian 2024" (the critic, `z-lit-*`, D7).
  Renderer (`use/format.ts` `plainHead`, `use/lines.tsx`).
- **When her words answer beside the page, the figures of the page's lines are said there, never in her
  words**, because the café's rule said "about 2 kg" of coffee where its table said 1.5 (the critic,
  `z-cafe-small`). Prompt (`TALK_FRAME`); not played yet.
- **When a need has a deadline, its dated steps are the primary; a part that stays empty until the person
  sends their material is no part, the steps to get it are**, because the mortgage's dated plan was the
  smallest part and the survey's page was a tally sheet of empty columns (the critic, `z-mort-*`,
  `z-surv-*`). Prompt (`OUTLINE_FRAME` weight, `TALK_FRAME` first sentence); not played yet.

- **When figures sit in tiles, draw the tiles flat on the panel's ground, one tint per group, with no
  border and no pill round a price, and a step of the accent each look sets**, because a priced pill in a
  bordered tile in a panel is three surfaces deep (the owner: "Card inside cards just don't work well"),
  and at 8% the light looks' tiles read blank, 1.04:1 (the critic). Wedding, `b1-wedding-2-before-open` →
  `b1-wedding-2-after-open`, `fin2-wed-small` → `e-wed-small`. Renderer (`use/treemap.css`) and token
  (`--lm-tile-step` in `palettes.css`).
- **When a part shows money, it writes every amount in one style: when one under a thousand has cents,
  all of them keep them**, because the dinners' board set "€4" beside "€7.50" (every D7 of the critic's
  re-shoot). One formatter decides once a part (`format.ts centsIn`, `figure(…, cents)`); a checklist, a
  table's money column, a board and a collage each ask it. Dinners, `fin-dinner-small` →
  `e-dinner-small`. Renderer.
- **When the model writes an amount in a table's words, the page writes it as it writes money; and a
  table sends its numbers in a money column, never as words**, because the flat's working read "170,000
  CZK" beside "CZK 9,200,000". Flat, `fin-flat-small`. Renderer (`format.ts moneyInText`) and prompt
  (`part_prompts.py`).
- **When a cell is not known, it is null, never 0; the column that answers the need comes second; and one
  table holds one kind of row**, because the flat's rows said "CZK 0" for effects not known, the café's
  reorder points were the last of five columns, and the sale's factors and example flats shared heads.
  Prompt (`part_prompts.py`).
- **When an overview shows a total, it says what it totals ("Total of 24 priced lines")**, because the
  trip's ¥1,515,400 stood beside "Book flights and family rooms now", never named. Renderer
  (`overview.tsx headOf`).
- **When a card stands on a light look, its shadow stays at its edge**, because a long soft shadow read
  as a grey band some 100 px under the cards. Wedding, `fin-wedq-small`. Token (`palettes.css`).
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
- **When a dashboard has fewer than six listings, say what was read as figures, each named and in one
  unit: the median, the range ("CZK 144,566 to 229,358/m²") and how many, from where and when; one
  listing is a sentence, not a range**, because three dots across 700 px is a widget around one line,
  "CZK 198,148 to CZK 198,148" says nothing, and then a range with no unit stood beside a "/m²" figure
  (the critic, D7). The dashboard's card takes the width of what it reads, never a strip half empty
  across the page. Flat and sale, `k-flat-small`, `k-sell-1920` → `m-flat-small`, `m-sell-1920`.
  Renderer (`STRIP_MIN`, `overview.tsx dashboardFigures`, `overview.dash.single`) and layout
  (`needs.css`).
- **When the median is the dashboard's figure, its figures do not say it again.** Sale,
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
- **When a part is opened (L1), it takes the stage's width, its source stands under it as one line, and
  every line stands, its body scrolling past a faded edge**, because the side pane copied the part at
  425 px and cut it with no count, and then the opened list kept its L0 limit ("9 more" beside an empty
  third, the critic). Every case, `b1-wedding-after-L1-0` → `r1-wed-L1-0`, `fin-trip-L1-1` →
  `e-trip-L1-1`. Layout (`needs.css`) and renderer (`use/whole.tsx`, one hunk).
- **When a part shows every one of its lines, it is not offered open**, because opened it showed the
  same three rows in a bigger frame (the critic: the appointments' and the café's tables). An overview
  and her writing open onto more. Layout (`needs.css`, the open button hidden by `:has()`).
- **When an overview is opened, it opens onto the parts it draws**: under its graphic each stands whole at
  the frame's width, every line with its ticks, notes, options and costs; a board, whose graphic is those
  very lines, gives its place to them. Because opened, the board kept its L0 width in the top third of
  the frame and added nothing (the critic: wedding, mortgage, literature review and Spanish plan
  opened). At L0 those parts stand aside and the graphic opens them. Mortgage, dinners, wedding,
  `k-mort-L1-0` → `m-mort-L1-0`. Layout (`NeedStage.tsx OverviewOpened`).
- **When a list in groups is opened, its groups stand in balanced columns of a reading width**, so the
  frame is filled and a line stays a glance from its cost (a group goes on in the next column, its head
  never alone at a column's foot: the rule above); a two-column ledger under an opened overview is as
  wide as it reads. Mortgage, dinners. Layout (`needs.css`).
- **When the opened part names where its lines came from, it names sums only where it has one**, because
  "counts and sums" stood under a list of steps. Renderer (`use/lines.tsx fromOf`).
- **When a list is opened, keep it at a reading width**, because a step's words and "in 22 days" stood
  1,100 px apart. Wedding, `r4-wed-L1-1`. Layout (`needs.css`).
- **When her words stand on the page (L0), they end on a whole paragraph or bullet with "Read all"**,
  never a sentence cut under a fade, because the job ad's and the literature review's cards cut a
  sentence at their foot. Opened, they end on a whole paragraph too and scroll past it ("The deal." stood
  under the opened draft's fade). Job ad, literature review,
  `k-job-open`, `k-lit-small` → `m-job-open`, `m-lit-small`. Layout (`needs/wholeEnd.ts`, shared with
  the decision panel).
- **When nothing is drawn, only writing is the page: two paragraphs or more after her first, or a long
  one**, because the Spanish plan's two-paragraph note stood as "What she wrote" with the questions
  docked beside it. Spanish plan, `b3-span-first` → `b3a-span-open`. Layout (`NeedStage.tsx written`).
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
- **When a table has more than two columns, its rows never stand without its head; its last row goes
  with it**, because "Speaking with a tutor 90 2 45" left no way to tell minutes from sessions (the
  critic, D4). A label and its figure read without heads, so a two-column ledger's head still gives way
  first. Spanish plan, `k-span-open` → `m-span-open`. Renderer (`use/whole.tsx stepAside`, one hunk).
- **When a board's groups still run past its room with one line each, the last groups step aside whole**,
  never a group's head cut at the foot (the Spanish plan's "Neighbours"). And an overview one row tall
  drops its sentence, so its graphic keeps the row. Renderer (`overview.tsx Board`, `overview.css`, one
  hunk each).
- **When a route's stops are laid out, each keeps a floor of about 160 px (13em) and the route wraps onto
  more rows**, because nine 120 px columns wrapped each stop to four or five lines. Trip,
  `fin-trip-small`. Renderer (`overview.css`, one hunk each).
- **When a table's column would hold the same words in every row, the model leaves it out**, because
  "Not booked yet" and "Add your off-shift times" filled every row. Appointments, `b2-appt-open` →
  `b2a-appt-open`. Prompt (`part_prompts.py`).
- **When a table's rows build a figure, they add up to it in a row of their own; amounts that only move
  the figure say so in their head ("not a sum")**, because the flat's "What sets its price" set a base
  and two amounts under an estimate they did not make up (CZK 11,100,000; the critic b4, D7). Prompt
  (`part_prompts.py`, table).
- **When a price per m² stands in a part's words, it is written the way the dashboard writes it
  ("/m²")**, because "CZK 165,000 per m²" stood in the table beside "CZK 205,767/m²". Flat. Renderer
  (`use/format.ts moneyInText`, one hunk).
- **When a plain ask is answered, the sentence opens with what was asked for (the figure, the time or the
  word), and the why comes after it**, because "6 minutes" stood mid-sentence in the egg's answer (the
  critic b4). Prompt (`TALK_FRAME`; its example is one that no case asks).
- **When nothing waits for a signature, the dock's signing place is a quiet line, not a card around
  nothing**, because "Nothing to sign yet" stood in a card beside every page (the critic b4). The line
  keeps its place and still opens the sheet; a card filed makes it a card again. Shell (`dock.css`, one
  hunk).
- **When she wrote something (a draft), it is the page**: with nothing drawn, words that run past their
  lead; beside parts, words past her note from 600 characters on (`WRITTEN`). Her first paragraph, which
  says what she wrote, stays with the questions. Because the job ad stood behind "Read all", first in the
  centred questions with an empty page behind, then in the docked panel beside its checklist. Job ad,
  `b2-job-small` → `b2b-job-small`, `b2-job-1-open` → `b2e-job-open`. Layout (`NeedStage.tsx`).
- **When a collage is opened, it keeps the panel's height**, because opened as a list is, it fell to one
  strip of tiles over an empty panel. Wedding, `fin-wed-L1-0` → `fin2-wed-L1-0`. Renderer
  (`overview.css`).
- **When an opened part scrolls, it ends on a whole line above its footer, its sum standing in the flow,
  and fades only at its top once scrolled**, because the trip's opened map stopped its loose bookings
  mid-line at a hard edge, and then the sticky total and the footer lay over the last rows (the critic:
  sale, trip, dinners opened). The whole end's rule is as specific as the fade's and comes after it, or
  the last row stands faded. Trip, sale, `k-trip-L1-1`, `k-sell-L1-2` → `m-trip-L1-1`, `m-sell-L1-2`.
  Layout (`needs/wholeEnd.ts`, `NeedStage.tsx`, `needs.css`).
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
- **When a part is opened, its list scrolls with the card**, because the list scrolled inside its card
  at a hard edge and the sale's opened checklist stopped mid-line under its total; where it rests, see
  the opened part's whole end above. Sale, `h-sell-L1-2` → `i-sell-L1-2`. Layout (`needs.css`).
- **When the decision panel is scrolled, by the person or by a focus, it comes to rest on a whole
  option**, because after an answer the café's panel, scrolled to its next question, stopped on half of
  "In my own words"; and its top fades while it is scrolled, because the words above are reached by
  scrolling back, not cut (the same scrolled panel cut her words at a hard top edge). Café,
  `h-cafe-1-open` → `i-cafe-scrolled` → `n-cafe-scrolled`. Layout (`needs.css`, scroll snapping on the
  parts `useWholeEnd` counts; `data-scrolled`).
- **When a money column holds nothing, it says nothing: its nil is a dash, as a ledger writes it, and an
  amount not known stays empty**, because the flat's effects assumed none and the ones not known both
  read "CZK 0", a figure no one gave. An empty cell is also a line a column does not apply to (a venue's
  cost per guest), so it is never written "not known". Flat, `k-flat-small` → `m-flat-small`. Part
  (`use/lines.tsx`, a table's money cell).
- **When an overview carries a figure, the figure outranks the person's title over it**, because the
  flat's 28 px estimate stood under a 32 px title and read as a footnote to it (the critic). Flat,
  `e-flat-small` → `g-flat-small`. Token-level CSS (`--lm-fs-answer`, 36 px, in `tokens.css`).
- **When she cites an address, it reads in the page's muted ink**, because the shared prose styled it
  with the app's own token, which Lumen does not set: the literature review's doi links stood at 1.6:1.
  Literature review, `b3-lit-small` → `b3a-lit-small`. Token-level CSS (`needs.css .prose-url`).
- **When dates appear on one page, they share one style ("Apr 1")**, because the route set "APR 1" in
  capitals beside "Apr 1". Trip. Renderer (`lines.css`, `RouteMap` uses the timeline's `whenOf`).

## Layout constants

Design rules, not a person's settings: each changes only how what is there is laid out, never what is
spent or decided, so none is in the settings catalogue. Their one home is the window's
`lumen/theme/layout.ts`, with a line each on why; the widths and sizes reach the sheets as custom
properties set on the frame (`--lm-read-*`, `--lm-size-*`), and `theme/layout.test.ts` holds every sheet to
them.

| Constant | Value | Why (the case that taught it) |
| --- | --- | --- |
| `STRIP_MIN` | 6 listings | fewer are a sentence, not a range: three dots across 700 px (flat, sale) |
| `LEAD` | 220 letters | her whole first sentences above a question; four clamped lines ended mid-phrase (wedding) |
| `WRITTEN` | 600 letters | beside parts, her words past her note are a part of the page (job ad redrawn) |
| `READING.list` | 64em | an opened list: a step and "in 22 days" stood 1,100 px apart (wedding) |
| `READING.table` | 72em | a table: "Coffee (kg)" stood 600 px from its 8 (café at 1920) |
| `READING.board` | 80em | an opened board: a line and its price one glance apart (dinners) |
| `READING.prose` | 65ch | her writing and her plain answer: a line of prose, about 65 characters (job ad, plain asks; at 68 the café's rule missed half the page at 1366 by 9 px) |
| `READING.range` | 40em | a range of listings: a scale of a handful, not a rule across the stage (flat) |
| `SIZES.stop` | 13em | a route's stop floor, about 160 px: nine 120 px stops wrapped to four lines (trip) |
| `SIZES.collage` | 18em | a collage is as tall as a handful of figures: nine took 1190 x 640 px (wedding at 1920) |
| `SPANS` | 3, 4, 6, 8, 12 | the spans a part may take of twelve; it takes the smallest that holds its width (the rule) |
| `MIN_GAIN` | 24 px | what a wider card must save to be widened: about a line (the dinners' steps across 1318 px for 4 px) |
| `MORE_LINE` | 28 px | the "N more" line under a part's last whole line, in its floor and its least |
| `GRAPHIC_FLOOR` | 116 px | an overview's graphic kept while it can: at 160 the Spanish board drew 156 of 200 |
| `BAND_MAX` | 240 px | under it an overview is a band, its head beside; past it, above: the trip's hero column, 350 px empty |
| `FOLD_FROM` | 8 lines | a collage folds its smallest only past it: the wedding's nine lines had folded to four |
| `NARROWEST` | 0.4 | how narrow a part may be drawn to share a row, of its width: at 0.55 the literature review's sources could not stand beside its evidence and showed 1 row |
| `PART_MIN` | 320 px | no part drawn narrower to share a row: past it a table's heads break word by word |
| `LEAD_WEIGHT` | 2 | the answer's hidden lines weigh double when layouts are weighed (the rule) |
| `NARROW_COST` | 0.1 | a px drawn narrower weighs a tenth of a px of lines hidden: at a quarter, the flat's table stayed stacked and cut |
| `EMPTY_COST` | 1 | ground beside a row while a part cuts, weighed by its share of the width and the row's height |
| `STRANDED` | 25% | "N more" beside ground wider than this share of the stage strands lines (the director, the z- pass) |
| `CUE` | 26 px | the "More below" line at an opened part's foot, kept free under its last whole row |

Two stay in the sheets because CSS cannot read a custom property there: a part's head lets its count go
under 340 px (a container query, the flat); and a scrolling edge fades over 28 px (a gradient stop).
`PARTS_SHOWN` (3, the parts beside the overview) is the page's own, in `needs/NeedStage.tsx`.

## What is still open

- At 1366 × 768 the docked panel holds her words, an answered question and one or two options; the rest
  scroll past a faded edge. A shorter option (its description on one line) would hold three.
- Outlines that wait for the answers now say what they will hold and, in their tag, when, once; no
  drawing of their kind, one height side by side (the critic, `fin-wedq-small`). Whether one quiet line
  per waiting part would say as much is still open.
- A table's column of one placeholder is a prompt rule only: the renderer could fold such a column into
  one line under the table ("Booked slot: not yet, for all three"), but `use/lines.tsx` is another
  session's file.
- A layer left mid-compose is now composed on its own thread; whether the window should show that it is
  still being composed when it comes back is not settled.

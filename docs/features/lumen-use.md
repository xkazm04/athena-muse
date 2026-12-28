# Lumen's Use workspace - a project's report, live, in layers

Built 2026-12-21 (the port's wave 1, the use track). Design: `docs/concepts/next-gen-ui/DESIGN.md`
("2 Use", "Layers of detail", "The shared bar"). Decision: ADR 0093. The shell around it: [Lumen](lumen.md).

## What it does

A project's Use stage (`#p/<id>/use`) draws its report from the daemon, each part a panel in three
layers.

- **L0, the overview.** One figure or graphic and one line of words:
  - a stat's figure with its unit (money in its currency);
  - a trend's latest reading over its line;
  - the items of a queue, a list or threads;
  - a pipeline's stages as bars;
  - the cards that wait on the person;
  - the report's note;
  - a range's median over its spread (lowest, middle half, highest);
  - a distribution: where most readings fall, over its bins, that bar marked, and how many readings it
    rests on;
  - what being wrong costs, side by side.

  A line that would be cut steps aside whole, its words kept as the tooltip. A list shows the items
  that fit and counts the rest; an item's details stand under its name, whole, when they do not fit
  beside it.
- **L1, a panel and its column.** The panel takes the stage. A trend and a distribution gain their axes.
  The column explains the figure and shows all of its data: a lead, the stats, then the records behind
  the figure, newest first, each with its own figure. A pipeline's column and an error cost's column
  read one stage or side at a time. A queue's tracks take a verdict there (keep, later, pass). Resting on
  a record ties it to the figure with a thread of light.
- **L2, one record.** Every field as it stands now, with money in its currency and readings in their
  unit. Also who wrote it, where its facts came from, and every revision before it with what changed.
- **States.** Reading (dashed outlines), refused (with Try again), empty (in the part's own words) and
  partly shown (a part without figures while the rest of the report stands).
- **Versions and the blueprint.** The Blueprint chip marks each panel composed, reused from a saved view
  or placed by the person's edit, with what it binds. The head's Versions chip opens a drawer over the
  stage. It arranges the report for a question typed there, or for a question answered before (the
  project's saved patterns). It lists every version kept, with how each was saved (arranged, reused,
  pinned, edited, rolled back, a source forgotten), and the one shown now. Holding "Hold to roll back"
  saves an earlier version as the newest; history is never rewritten. In a part's column, "On the
  report" pins it, makes it wider or narrower, or takes it off on a hold, through the same door as a
  composed spec (`PUT .../report/spec`).
- **The shared bar's promises.** Each opens as a drawer over the stage from a chip in the head:
  - **What waits on you.** The chip counts it, and the bar counts it beside each project. Cards to
    sign, a twin's drafts, overdue requests and promises, and routines that fail or missed their run.
    A card opens on the sheet and a record opens at L2.
  - **Rules.** Every rule that holds in the project, with where it comes from and why, before it bites.
  - **Receipts.** What was done, by whom, to what, and how it went, newest first, a page at a time.
  - **Sources.** Where the records came from, grouped by origin with what each wrote. "Hold to forget"
    forgets every revision a source wrote and says how many, and how many parts left the report.
- **Her turns.** The dock's question streams through `runTurn` with the project's id.
  - **Her parts.** The parts she shows in a reply (`show_blocks`) stand at the head of the grid, tagged
    "In her reply", in the same three layers. Their column offers "Pin to the report".
  - **What she recalled.** A panel lists the memories held for the turn: how each came (kept for every
    turn, or found for the question), who noted it, and whether it is a fact. "Not this one" asks the
    same question again without it (`exclude`).
  - **The lens follows.** It moves to the part she just showed, and to a report panel her words name.
- **Delivery.** While the project is active and something is in it, the dock offers "It's delivered. What
  next?"; an empty one is delivered on the Develop step. It marks
  the project delivered (`POST /spaces/{id}/phase`, which asks no signature), reads the projects again
  so the bar says Delivered, and opens Develop. A refusal shows as "Not delivered" in the head, with its
  reason as the tooltip.
- **Pointing.** Every figure, chart mark, list item and record row carries `data-ref`, so Alt+click adds
  it to the question.
- **A built-up project** (22 Dec 2026, [golden-walks.md](golden-walks.md)). It stands as its signed
  blueprint: one panel per tile in the archetype's arrangement, drawn by the report's part of the same id
  or waiting for its first reading with its drawing and its sources, never a guessed figure. Every stage
  keeps whole panels in the rows its height holds and counts the rest in the last place. While its page
  has never been arranged and something is kept, the head offers to arrange it
  ([report.md](report.md#a-built-up-page-fills-as-the-first-facts-arrive)).
- **Figures in panels** (22 Dec 2026, [report.md](report.md#figures-in-panels)). A tile is drawn by the
  report's part that names it (`tile`), under the tile's id and label. A part of her reply that fills a
  tile takes the tile's place while the reply stands, keeping its own id so the lens follows it. Five more
  parts are drawn at all three layers:
  - **A graph of work.** It is laid out in layers along the panel's longer side. The chain that sets the
    date is marked, a piece past its due date is outlined in warning, a done piece carries a tick, and a
    dropped piece is faint. Its figure is when the chain ends, and its line names where the chain starts.
    In a short panel the discs go unnamed rather than one name standing on the next disc; each keeps its
    name as its title. The column lists the chain, then the rest, each opening its record.
  - **A gauge.** It is a ring between the ends read from the records, with the first reading marked. The
    ring stands beside its words in a wide panel and above them in a tall one, with its figure inside once
    it has room. The column says no target is set.
  - **An evidence matrix.** Sources run down and claims across. Each cell is shown in work (filled),
    only said (half) or not covered yet (dashed), with a legend. Each claim counts the sources that show
    it in work. The column lists every cell's quote.
  - **A map.** Places are drawn on a plain projection, with a scale bar measured from the readings and
    price pills where they stand clear of each other (a dot where one would cover another). Nothing is
    fetched. The column lists the places, cheapest first.
  - **A gallery.** The project's pictures sit side by side with their captions, read through
    `GET /spaces/{id}/files/{file_id}`. The column lists them by caption, and a picture opens large at L2
    over its record. The window keeps the pictures on screen and the newest sixty others; the memory of an older one
    is let go (`lib/pictures.ts`, also the build-up's pictures and those of a list's options).
  - **A trend's rows.** Signals are shown one row each, with a label, a spark and the latest reading.

  A graph, a gauge and a map keep left to right under Arabic; a matrix and a gallery mirror with the
  page. A figure with nothing to draw says so in its own words, and the drawing in of the chain and the
  ring stops under reduced motion.

- **The head.** The question the report answers, its key words accented when the daemon names them (a
  report's `question_key`, a built-up plan's `title_key`), isolated so they keep their direction under
  Arabic; the title reads as data, in its own direction. Above it the line of facts, as the prototype's:
  the project, its role (the plan's domain; the phase for a project not built up), the day the report was
  read, and its counts (panels or parts, the version). Items that do not fit step aside from the end.

## Decisions

- **The head's key word and its line of facts** (the differences track, 22 December 2026; the owner
  approved the parity walk's difference). The prototype writes the key word into its scenes ("Can we
  ship 1.0 on <em>18 March</em>?"); the port's daemon names it beside the question, and the door keeps it
  only as it stands there, so it never adds a word and a question still holds no figure ("Will Relay
  ship <em>on time</em>?"). The window accents the first place it stands. The role is the plan's domain
  ("Software"): the prototype's own roles ("Release 1.0", "Backend Engineer") are a project's, which no
  plan names yet. The day is the report's reading, in the reader's calendar with Western digits.

## How it works

- `src/lumen/use/register.ts` registers the stage and a renderer for every kind (`registerBlock`). It is
  called from `src/lumen/stages.tsx`.
- `parts.tsx` holds the renderers and `stateOf`; `figures.tsx` and `figures.css` the figures in panels,
  drawn with `pieces.tsx` (the figure, the glance and the column). `charts.tsx` draws the charts in SVG at the measured
  size. `fit.tsx` holds the fit rules. `records.tsx` holds the records behind a figure and the record
  card. `format.ts` says figures, units, currencies and fields through `t()`.
- `POST /spaces/{id}/report/evidence` (`src/athena/report/evidence.py`) answers the records a binding
  reads now, with the same matching as the figure, newest first, at most 60, with a total.

## Verified

- `tests/test_report_evidence.py` checks the following:
  - a count lists what it counts;
  - readings come newest first with their figures and units;
  - money keeps its currency;
  - an overdue request carries its days;
  - the cap with its total;
  - refusals come in plain words.
- `src/lumen/use/use.test.tsx` checks the following:
  - every kind is drawn on real values;
  - a part's state comes from its value;
  - the column reads the evidence and retries on a refusal;
  - a record shows its revisions, origin and currency;
  - Arabic keeps Western digits.
- `src/lumen/use/blueprint.test.tsx` checks the following:
  - versions with their marks;
  - a rollback only on a hold;
  - arranging for a question and for one answered before;
  - a part made wider and taken off through the spec.
- `src/lumen/use/promises.test.tsx` checks the following:
  - what waits, with a card opening on the sheet;
  - the rules with their sources;
  - receipts a page at a time;
  - a source forgotten only on a hold.
- `src/lumen/use/turns.test.tsx` checks the following:
  - the question and `exclude` are kept;
  - a reply's part is drawn and pinned;
  - "not this one" asks again without that memory;
  - another project's turn is not drawn.
- `src/lumen/use/deliver.test.tsx` checks that delivery opens Develop, that a refusal stays on Use,
  and that the offer shows only while the project is active.
- `src/lumen/shell/shell.test.tsx` walks L0, L1 and L2 and back with Escape.
- `src/lumen/use/arrange.test.ts` and `src/lumen/use/workspace.test.tsx` check a built-up project's
  arrangement and its waiting panels (see [golden-walks.md](golden-walks.md)), and the head: the plan's
  key words accented with its domain, day and counts, a composed question's key words isolated under
  Arabic in a title read as data, and none accented that are not in it.
- `src/lumen/use/figures.test.tsx` checks the following:
  - each figure at L0 and L1 on the daemon's values;
  - the chain marked and named;
  - a gauge with no target;
  - a matrix's cells and legend;
  - a map with a scale and no outside request;
  - a gallery read from the project's files;
  - a trend's rows;
  - the empty and partial states;
  - a name cut only at a word's end;
  - a tile drawn by the part that names it while the others wait;
  - a reply's part in its tile's slot;
  - a part left out worded by its code under Arabic, and an older reason as written.
- The figures were walked in a browser on the showcase on 2026-12-22 at the four sizes, at L0, L1 and
  L2, under Arabic and with reduced motion ([dev-modes.md](dev-modes.md#verified)): no text under 12 px,
  nothing overlapping, no console error and no request beyond loopback.
- A browser walk ran on 2026-12-21 against a daemon seeded with `scripts/business_fixture.py`, plus
  invented fees, requests, a promise, watch time and two memories, and a range, a distribution and an
  error cost added to the report. It used the scripted engine, taught for the walk alone to show
  parts. It walked L0, L1 and L2 of every part at 1280 × 720, 1366 × 768, 1440 × 900 and
  1920 × 1080, plus every drawer, a turn with its parts and recalled memories, a pin, a forgotten
  source and a delivery. It found no text under 12 px, nothing clipped or overlapping, no console
  error and no request beyond loopback.

## Open

- The scripted engine shows parts (`show_blocks`) only in the showcase's projects (ADR 0098); in any
  other project a simulated turn draws no reply parts, and only a model engine does.

- The older report page (`Block.tsx`) still draws `range`, `distribution` and `error_cost` as "could not
  be shown".

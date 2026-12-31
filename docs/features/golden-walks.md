# Golden walks - the 50 golden paths walked through the app, and the workspace they build

Built 2026-12-22 (the port's golden track). Design: `docs/concepts/next-gen-ui/FRAMEWORK.md` (§10, the
measures; §1.7, "What was checked is what gets built"; §6, the archetypes), the golden paths in
`docs/concepts/next-gen-ui/golden/`, and the prototype's five projects. Decision: a built-up project's
Use is its signed blueprint, below. It needs an ADR number, which the Director assigns at merge.

## What it does

- **The runner stands still since the talk came.** It presses the older question card, and a build-up now begins and is asked
  as [a talk](interview.md): a run on 31 December 2026 stopped at the first sentence. What stands below is how it walked before;
  `tests/test_buildup_golden.py` still takes all 50 paths from the sentence to the workspace over the routes.
- **The runner** (`scripts/golden/`, see its README). It walks each golden path through the real app in
  Chromium, on a fresh daemon and data folder:
  1. the sentence on `#start`;
  2. the build-up, answering each card one of the five ways out;
  3. the one signature, held;
  4. the workspace in Use, at L0 and L1;
  5. a turn;
  6. delivered, on the step after Use (the dock suggests it only once something is in the project);
  7. Develop, with its suggested path signed.

  Each path gets `run.json` and a screenshot per stage. The run gets `report.md` and `report.json`.
- **What each walk records.**
  - The §10 measures: questions asked against the budget, Decide for me, answers changed, the time to
    the first sketch and to the first useful overview (both measured), and signatures held, declined
    or edited.
  - Against the path: whether the intake, the archetype, Use's panels and Develop's suggestion are the
    path's.
  - From the screens: console errors, requests beyond loopback, text under 12 px, cut text, text
    outside the window, and whether Use scrolls at 1280 × 720. Use is also checked at 1920 × 1080.
- **Scripted, and labelled so.** Everything runs on the scripted engine, which replays each path, and
  a scripted persona whose policy presses every way out (`cases.py way`). The persona's numbers measure
  that policy. "Did Athena understand what you need?" is left `null` for a persona model.
- **A real engine later.** `--real ENGINE` switches the daemon's engine and the persona at once. The
  persona model then answers, may decline the signature, and reviews the workspace.
- **A built-up project's workspace in Use.** A project built up from one sentence opens in Use as the
  blueprint the person signed:
  - **The panels.** One panel per tile, in the archetype's arrangement, each named as in the blueprint.
  - **A panel with data.** A tile whose report has a part of the same id is drawn by that part.
  - **A panel waiting for data.** Any other tile waits for its first reading. It shows:
    - the blueprint's own drawing for that tile, grown to fill the panel as a dashed outline;
    - "Will show …";
    - "Not read yet · from" its sources.

    Nothing in it is a figure, and its dashed border says it waits, so it wears no tag. Its name, the
    blueprint's, wraps to a second line whole rather than ending in an ellipsis. In a wide band the
    words stand beside the drawing. A drawing of many
    like things (milestones, a grid, frames, rows) repeats across the room; one of lines stretches.
  - **L1.** The column says what the panel will show and what it reads and feeds, with each gate
    marked. It gives the answers that put the panel in the plan, read from the build-up, and when it
    was signed.
  - **The head.** It carries the project's title, the panel count, and the sources it was signed to
    read. It does not offer to arrange the report: the archetype arranges the panels.
  - **The default layout.** Its generic counts are not drawn.
- **Arranged to fit.** Every Use stage now keeps whole panels inside the rows its height holds. That is
  3 rows at 1280 × 720 and 1366 × 768, and 4 at 1920 × 1080. What does not fit is counted in the last
  place, and each counted panel opens at L1 from there. A composed report keeps its parts' sizes in
  order.
- **The head gives way.** When the title would be cut, the head's tools fall back to their icons. The
  head is measured again whenever the title's words change.

## The decision: a built-up project's Use is its signed blueprint (ADR number at merge)

**Context.** FRAMEWORK §1.7 says the approved blueprint turns into the workspace in place. The first
walk of all 50 paths found that Use drew the daemon's default layout instead, below. That layout holds
generic counts of requests, promises and files. It matched none of any path's blueprint panels, and it
scrolled at 1280 × 720 in 18 paths. The daemon composes a report only on a real engine. The report's
door also takes only record-kind bindings and titles without digits, so a tile cannot become a report
part without changing the report's vocabulary.

**Decision.**
- **Where the blueprint is drawn.** The blueprint is drawn on the client from
  `GET /spaces/{id}/workspace`. A tile's panel is drawn by the report part whose id is the tile's id,
  when there is one. A composer that names its parts by tile id then fills the panels with no change
  here.
- **Until then, the panel waits.** It is drawn as the blueprint drew it, with where it reads. No figure
  appears that was not read.
- **The archetype arranges the stage.** It leads with its telling drawing:

  | Archetype | Lead |
  |---|---|
  | flow | the figure, 6 × 2 |
  | pipeline | equal stages side by side |
  | matrix and canvas | the grid or the frames, 8 × 2 |
  | map | the map, standing the full height |
  | ledger and timeline | a band across the top |

  The rest are placed beside the lead and below it, in as few rows as hold them, with whole panels
  only.
- **Other parts.** Parts a composition adds beyond the tiles follow the tiles. The default layout is
  not drawn for a built-up project.

**Consequences.**
- On the scripted engine every built-up project shows waiting panels. A project shows figures only once
  it has records and a composition that names its parts by tile id. That composition is not built: it
  needs the report's vocabulary to bind a tile, which is a later decision.
- A project made before build-ups, or a daemon without the route, keeps its report as it was. It now
  fits the stage's rows, with the rest counted.

## Decisions

### A report part fills a blueprint tile by its id

The owner approved "figures in panels" on 22 December 2026. The port's ADR range is used up, so the
decision is kept here.

**Context.** The decision above drew a tile from the report part whose id was the tile's id, and left
naming parts by tile to a later change of the report's vocabulary. That vocabulary had no part for a
graph of work, a gauge, an evidence matrix, a map or a gallery, which are the figures most blueprints
draw. So a built-up project's panels waited even where its records held what they would show.

**Decision.**
- **A part names its tile.** A report part may carry `tile`, the id of one of the project's blueprint
  tiles.
  - The report's door checks it against the signed workspace (`report/tiles.py`), like any other field.
  - A project with no blueprint, a tile the blueprint does not hold, or a second part on one tile is
    refused with its reason.
  - A part whose id is a tile's id and that names no tile fills that tile, as before.
- **Both the composer and her chat may fill a tile.** The composer is told the tiles, each with its
  drawing and the parts that fit it. Her `show_blocks` takes `tile` too, and the window draws that part
  in the tile's place while her reply stands. Pinning the part puts it there on the report. A tile the
  person pinned a part into is not taken.
- **Five more parts, every figure from records.** These are a graph of work, a gauge, an evidence
  matrix, a map and a gallery, plus a trend's rows ([report.md](report.md#figures-in-panels)).
  - A gauge's ends and marks come from the part's own data. No target field was added: the owner chose
    not to hardcode one.
  - A map fetches no outside tile, and a gallery reads only the project's own files.
- **A tile with no part waits**, exactly as before, with its outline and "Will show …".

**Consequences.**
- A golden path built up with no records keeps every tile waiting. No sample records were written for
  the paths: the owner shortlists the paths first.
- The showcase's four built-up projects fill their tiles from their own seeded records, labelled
  simulated ([dev-modes.md](dev-modes.md)). Eldervale's frames fill their tile once its round is signed.
- A model composer fills tiles only where the records hold what they draw. Teaching it to prefer a
  tile over a part of its own is a prompt matter, which `vocab.GLYPH_FITS` starts.

## How it works

| File | What it holds |
|---|---|
| `cases.py` | The cases and the scripted policy. |
| `persona.py` | The scripted and model personas, with strict parsing of a model's replies. |
| `walk.py` | One walk. It waits for the page's finite animations before each screenshot and check. |
| `checks.py` | The screen checks, run in the page. |
| `report.py` | The report. |
| `run.py` | The command line. |

**Use** (`apps/desktop/src/lumen/use/`):

| File | What it holds |
|---|---|
| `arrange.ts` | `arrange` places the tiles for an archetype. `fitParts` keeps a composed report's parts to the rows. `rowsFor` turns the stage's height into rows. |
| `workspace.tsx` | The spec hook, the tiles with their sources and outputs, the waiting panel and its column, and the panel that counts what did not fit. |
| `workspace.css` | The waiting panel's look, kept apart from `use.css`. |

The shell's `PanelGrid` takes `rows` and reports its height. A panel takes `spare`, so it stays off the
overview but opens at L1.

## Verified

`tests/test_golden_runner.py` checks the following:
- the case list is the 50 paths, with their budget, intake, archetype, develop and tiles;
- a selection reads ranges, numbers and ids;
- the scripted policy presses every way;
- a model's answer and review are read strictly;
- the report sums the measures and names what failed per path.

`apps/desktop/src/lumen/use/arrange.test.ts` checks the following:
- the rows each window holds;
- every cell of the rows filled exactly once, for every archetype, 1 to 12 panels and 1 to 4 rows;
- each archetype's lead;
- a pipeline's equal stages;
- what does not fit counted in the blueprint's order;
- a composed report's parts kept to the rows.

`apps/desktop/src/lumen/use/workspace.test.tsx` checks the following:
- the panels are the blueprint's, in the archetype's order;
- the default counts are left off;
- the head carries the title and sources;
- a waiting panel says its sources and what it feeds, with no figure;
- its column gives the answer that put it there;
- a report part of the same id draws the panel;
- a project not built up keeps its report;
- panels that do not fit are counted and open from the count;
- a drawing repeats, stretches or stays whole by the panel's shape.

## The first walk (22 Dec 2026, before any fix)

All 50 paths ran on the scripted engine with the scripted persona. These are the measures, taken on
this computer's clock:

- **The walk.** 50 of 50 walked to the end.
- **Questions.** 228 asked, against a combined budget of 318. None went over its budget.
- **Matched to the path.**
  - The intake, the archetype and Develop's suggestion were the path's in all 50.
  - **Use's panels were the blueprint's in none.** Use drew the daemon's default layout: generic counts
    of requests, promises and files.
- **Clean.** 0 console errors and 0 requests beyond loopback.
- **Times.** The first sketch came in 0.28 s (median) and 0.44 s (max). The overview came in 11.3 s
  (median) and 14.5 s (max). The overview time includes the walk's own pace: about five answers, each
  waited for, and a 1.5 s hold.
- **Use at 1280 × 720.** It scrolled in 18 paths.
- **Text cut in the build-up.**

  | Where | Paths |
  |---|---|
  | The signature card's title | 47 |
  | Answer values | 27 |
  | The person's sentence in the card's head | 17 |
  | Blueprint names | 17 |

- **Text cut on the Develop sheet.** The sheet's title was cut in 23 paths.
- **The Ready card's own action.** It was pushed out of view in 20 paths. The walker could reach it only
  by scrolling the card in code.
- **Reopening an answer.** The walker could not reopen an answer before signing in 8 of the 16 paths
  that try. A wide intake folds the earlier answers away. The walker now unfolds them first, as a
  person would.

## The second walk (22 Dec 2026, after the fixes)

All 50 paths ran again on the same engine and persona, with every fix above except the panel names.
Those were fixed after this walk, and five of the paths were walked again.

**The walk.**
- 50 of 50 walked to the end.
- 0 console errors and 0 requests beyond loopback.

**Use.**
- Use's panels were the blueprint's in all 50 paths. In the first walk they were in none.
- Use fitted 1280 × 720 in all 50. In the first walk it scrolled in 18.

**The build-up.**
- The walker reopened an answer before signing in all 16 paths that try. In the first walk it managed 8.
- Cut text in the build-up fell from 510 to 29.
  - 24 of the 29 are the shell's lens caption beside the blueprint, which is placed past the window's
    edge.
  - The other 5 are blueprint names in 2 paths whose wing has more parts than room.

**Cut text in Use and Develop.**
- **The panel names.** 19 blueprint panel names were cut, in 11 paths. They now wrap whole. Of the five
  paths walked again, none had a name cut.
- **The shell's reply bubble.** The rest is her line in the bubble, cut at one line, in 18 paths on Use
  and 38 on Develop.
- **The figure.** The Develop outcome's figure is no longer clamped.

**Text under 12 px.** None, in either walk.

**Times.**
- **The first sketch.** 0.23 s (median), 0.6 s (max).
- **Signature to Use.** About 3.3 s (median) in both walks. That includes the 1.5 s hold.
- **To the overview.** 16.6 s (median). This is not comparable with the first walk's 11.3 s: the second
  walk waits for the page's animations to end before each screenshot and check.

**What the measures suggest** (proposals; the formula is unchanged).
- **The budget never binds.** In every golden plan the plan has no more questions than its budget. 228
  were asked against 318 (median 75 % of the budget). Only 7 paths reached their budget exactly.
- **The budget by intake,** measured before every question was asked in words (ADR NEXT-up). Calibrate (86 %) and pick (81 %) use most of their budget. Sort (64 %),
  import (66 %) and converse (68 %) use the least, as if their material answers part of what would
  otherwise be asked. Worth testing with a real engine: a mode term in the budget, such as -1 for sort
  and import.
- **Module order.** Outcome came first in 41 paths. Evidence and method were asked in 47 of 50, so they
  are the core. Cadence (3) and budget (2) are rarely asked.
- **Decide the rest.** It was pressed in only 2 of the 10 paths that try. Those plans have five
  questions or fewer (median 4.5), so "Decide the rest" rarely has anything left to decide.
- **Mode, archetype and develop default.** All three matched in 50 of 50, by construction: the scripted
  engine replays each path, and the daemon's rules agree with the catalogue. Whether the mode suits a
  person waits for a persona model.

## Open

- **Figures in the panels for the golden paths.** The report can now bind a tile (see Decisions), and the
  showcase fills its tiles. A golden path's walk still shows waiting panels, because the scripted build-up
  writes no records and no sample records were written for the paths. That waits for the owner's
  shortlist of paths.
- **Answers changed after the workspace was built**, and "Did Athena understand what you need?". Both
  wait for a persona model (`--real`).

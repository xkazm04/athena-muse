# 0093 - The Use workspace draws every part in layers and reads the records behind each figure

Status: accepted
Date: 2026-12-21

## Context

Lumen's shell (ADR 0085) drew the Use stage as a stand-in: each report part as a placeholder, and at L1
every record of the part's kind, read with `GET /spaces/{id}/records?kind=`. That list is not what the
figure counts. A queue of tracks without a verdict listed every track, a pipeline's stage listed nothing
of its own, and a stat's reading did not say which reading it was. `DESIGN.md` asks for provenance in
reach: from any figure to the records it was computed from, with origin, unit and currency.

The report's renderers are registered by kind (`registerBlock(kind, {body, more, sub})`), and the
registry's signature is `(block, value)`. A part's column also needs the project, the report around it
and the panel it is drawn in.

## Decision

1. **The records behind a figure are the daemon's.** `POST /spaces/{id}/report/evidence` takes one
   binding (a part's, a pipeline stage's or a side of an error cost) and answers the records it reads
   now, newest first. It uses the same matching as the figure (`report/compute.py`), so the list is what
   was counted. Each item carries its own figure and unit where the binding names a field. The list
   holds at most `EVIDENCE_MAX` (60), and its `total` counts all of them. It is a POST because a binding
   is a structure, not a path. It reads and never writes. A binding is checked as a composed one is
   (`validate.binding`), and a refusal is said in plain words.
2. **One record at L2 is its history.** `GET /records/{id}/history` shows every revision: who wrote it,
   where its facts came from (`origin`), what changed, and money in its own currency. A reading with a
   unit says that unit. Nothing is computed on the screen.
3. **Renderers read the rest through a context.** `PartContext` (the project, the report or reply, the
   panel id, and a reload) wraps each part's body, column and record. The registry keeps its signature,
   so a renderer registered by another track still fits.
4. **Fit rules for real data.** L0 measures what it holds. A line that would be cut steps aside whole,
   and its words go to the panel's tooltip. A list shows the items that fit and counts the rest. A chart
   is drawn in SVG at the pixel size it is given, with text through the type tokens, so nothing reads
   under 12 px. Everything reads whole at L1. A time or number axis keeps left to right under Arabic.
   A pipeline's stages and the ways of being wrong mirror with the page.
5. **Two currencies are never added.** An error cost whose sides carry different units shows the count
   of records as its figure, and each side its own sum.
6. **Drawers over the stage.** The head's tools open drawers: panels drawn only while open, over the
   stage at L1, closed with Escape like any panel: what waits on the person, the rules, the receipts,
   the sources (each forgotten on a hold) and the report's versions. There the person
   arranges for a question or for one answered before, and rolls back on a hold. A part's own column
   holds its place on the report: pin, wider, narrower, and take off on a hold, each through
   `PUT .../report/spec`. When the head's title would be cut, the tools give back their labels and keep
   their icons, counts and tooltips.
7. **Her turns on the stage.** The parts of a reply are panels at the head of the grid, tagged "In her
   reply", pinned with `POST .../report/pin-part`. What she recalled is a panel of its own. The turn
   store (`shell/turn.ts`) keeps the question and the memories left out, so "not this one" runs the
   same question with `exclude` grown by one. The lens moves to a part when she shows it, and to a
   report panel when her words name its title.
8. **Delivery asks no signature.** "It's delivered. What next?" is a prompt on the dock, as in the
   prototype. The daemon's phase step asks none: once delivered, everything still reads and runs, and
   the project can grow again or be closed. So the stage sets the phase, reads the projects again, and
   opens Develop. Closing, which cannot be undone, stays where it is signed today.

## Consequences

- The stand-in `shell/UseStage.tsx` is superseded and can be deleted. `src/lumen/stages.tsx` registers
  `src/lumen/use` in its place.
- A column's records cost one request per binding read, never per figure. A pipeline reads one stage at
  a time, the one the person chooses.
- `range`, `distribution` and `error_cost` are drawn in Lumen. The older report page (`Block.tsx`)
  still draws them as "could not be shown".

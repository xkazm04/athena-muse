# 0122 - A stage comes when it is shown, its sheets with the window

Status: accepted
Date: 2026-12-28
Amended 2026-12-29, point 1: her own page (`#avatar`) came only when somebody went there; it is brought in idle time too,
like the others. It comes no sooner for that, but the page before it stands until hers is whole: the stage was empty for
21 ms before, and for 86 to 115 ms with a processor four times slower.

## Context

The window read every stage and both languages before it drew anything: 2.2 MB of script, a quarter of it Arabic, for a
page that needs a third. Only the first meeting came later.

## Decision

1. **A stage is brought the first time it is shown,** and the others one after another while the window is idle, so the next
   page is usually there already. A stand-in holds its place in the registry and gives it up to the real one.
2. **The first page is read while her service wakes,** and the line of the start stands until it is there: no empty stage.
3. **The sheets stay with the window,** in one list in one order (`lumen/sheets.ts`). Two rules of the same weight are decided
   by order, and a sheet that came with its stage would win over the frame's.
4. **English comes with the window, since every key falls back to it; another language when it is asked for.** Until its
   words are here the window stays whole in the one it has, its direction too.
5. **How a card reads on the sheet comes with the window.** A card can be opened anywhere, and it must never be shown raw
   because a page was not there yet.

## Consequences

- Script read at the start: 2,182 KB before, 760 KB and the first page's own part after (`vite build`, 28 December 2026).
  The window's memory at home: 4.5 to 3.5 MB (`scripts/perf/probe.mjs --only boot --slow 4`).
- **The time to the first page did not change** on the owner's computer (home 664 and 671 ms, median of ten starts, a
  processor four times slower): the engine compiles a function when it is first called, so script that was never used cost
  reading, not running. A slow disk was not measured.
- A page asked for in the first seconds, before the window was idle, shows the frame with an empty stage until it is
  read: up to 180 ms with a processor four times slower.
- Tests see every stage and language at once, by two aliases in `vite.config.ts`.

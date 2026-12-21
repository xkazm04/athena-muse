# 0088 - Lumen's stage is laid out at the window's own size, and the main window is at least 1280 × 720

Status: accepted
Date: 2026-12-21

## Context

The prototype draws one stage at an 860 px design height and scales it to the window with
`transform: scale`. At 1280 × 720 its labels read at about 9 px. The desktop app is resizable and holds a
12 px floor (ADR 0016). The owner chose a responsive stage with that floor.

The main window's minimum was 960 × 640. At that width the dock's three cells (her words, the question,
the trusted frame) and the bar's projects and chips do not fit side by side at a readable size.

## Decision

1. **No scaling.** The frame is a grid at the window's own size: the bar, the stage and the dock in rows,
   each from a token (`--lm-bar`, `--lm-dock`, `--lm-head`), a little shorter under 820 px of height,
   where the question's size steps from 32 to 28 px so it keeps its line.
2. **The stage is twelve columns.** A panel spans its share; rows share the height until there are more
   than fit, then the grid scrolls and its foot fades. Under 1100 px of canvas a small panel spans half.
   L1 places the focused panel over the stage's body, outside the scrolling grid, so scrolling never
   moves it.
3. **The bar gives way in order, never overlapping.** By container queries: the clock first, then the
   chip labels (their icons stay, each named in its tooltip). By measure: the other projects' names step
   aside only when the rail would not fit, their dots staying, each named. Sources beyond three are
   counted. With replies in the header, the island takes the middle and the projects show as dots.
4. **The main window's minimum is 1280 × 720** (`apps/desktop/src-tauri/tauri.conf.json`).

## Consequences

- At 1280 × 720 every word reads at 12 px or more, and a browser walk at 1280 × 720, 1366 × 768,
  1440 × 900 and 1920 × 1080 found no text under 12 px, nothing clipped or overlapping, no console
  error and no request beyond loopback.
- A smaller screen cannot open the main window smaller than 1280 × 720; the person's other window
  (her window) keeps its own minimum.
- A report with many parts scrolls rather than shrinking each part below what reads.

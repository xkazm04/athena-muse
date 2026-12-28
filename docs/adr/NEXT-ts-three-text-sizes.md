# NEXT-ts - Three text sizes, and one scale that reaches every word

Status: accepted
Date: 2026-12-28

## Context

The text size had two steps, and `large` raised only the three sizes under the headings. The owner asks
for one choice of three, with today's size the smallest, and typography held in tokens.

## Decision

- `standard`, `large`, `largest`. The six steps are 12/13/15/18/24/32, 14/15/17/20/26/34 and
  16/17/19/22/29/38; the two display sizes 40/48, 42/50, 46/54. A stored `large` keeps working.
- `ui/look.css` raises the steps. Every other size is made from them; one that is not on the steps adds
  `--fs-grow` (0, 2, 4 px), so that no size keeps a list of its own.
- Lengths that hold letters and are set in code follow the body size (`inLetters`, `lumen/theme/layout.ts`).
- Where larger letters need room: the dock is taller (not Home's), fewer sources stand beside a stage's
  question, and a box measured before the size changed is measured again.
- Her own pages are not told: the frame draws them larger as a whole (16/14, 18/14).
- `ui/type.test.ts` fails when a type token stands still at a larger step, or words are sized by a number.

## Consequences

- `large` now raises headings too, so a person who chose it sees larger headings.
- Home holds its two card heights, its lift of the day's line and its window-led clamps to standard letters
  until its own session takes them.
- A title or a chip may end in an ellipsis at a larger step where it stood whole at standard.

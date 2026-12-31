# 0108 - Every place wears the light the person chose

Status: accepted
Date: 2026-12-27

## Context

ADR 0086 gave the app three palettes and let only the setup wear the one the person chose, because the prototype did.
Settings joined later. Home, the projects, memory, her book, the chores, the twins and the Think lab stayed on Lumen,
the night. Whether a project should wear Pearl or Dune was noted as open for the owner.

The first meeting (ADR 0113) asks "In what light?" and gives the reason: "You'll have me open for hours. It should be easy
on your eyes." Whoever answered "Day" was then taken from a light page to a black one, at the moment the meeting ended.

## Decision

1. **The palette the person chose is worn in every place.** By hand or by the clock (ADR 0109), it is the same light
   everywhere, and it changes everywhere at once.
2. **A page whose look names a palette keeps wearing its own.** A wedding's page stays Pearl by night. The Look chip gives
   the page its usual one back, and the usual one is now the person's.
3. **No stage decides.** `StageOwner.palette` is gone, so a new place cannot forget it.

## Consequences

- Amends ADR 0086, point 3.
- One line in `LumenShell.tsx` changed what is worn. No sheet had to follow: the colours of every place already stood in
  `palettes.css` for all three palettes, and the contrast gates have read every warmth on every material in each of them
  since they were written.
- Looked at on 27 December 2026, on the five showcase projects at 1280 × 720: all twelve places by day and at dusk, 24
  pictures, nothing unreadable and nothing left dark. Not looked at that way: larger windows, Arabic, and the panels opened
  one by one.
- Whoever chose Pearl or Dune for the setup before will find their projects in that light after the update.
- Amended by [ADR 0225](0225-her-small-window-is-one-line.md) on 31 December 2026: her small window wears the same light. Until
  then: her own small window is not part of this. It has a light or dark theme of its own (ADR 0012) that follows the system
  unless it is set, so by day it can stand dark beside a light app.
- Rejected: asking about the light in the meeting and saying that it is only for the setup (it would be the one answer of
  the meeting that changes nothing).
